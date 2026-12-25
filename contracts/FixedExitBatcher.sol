// SPDX-License-Identifier: MIT
pragma solidity 0.8.27;

import {FHE, ebool, euint64, externalEuint64} from "@fhevm/solidity/lib/FHE.sol";
import {ZamaBscConfig} from "@fhevm/solidity/config/ZamaConfig.sol";
import {IERC7984ERC20Wrapper} from "@openzeppelin/confidential-contracts/interfaces/IERC7984ERC20Wrapper.sol";
import {IERC20} from "@openzeppelin/contracts/interfaces/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";

/// @notice Extended wrapper interface exposing the internal-ciphertext `unwrap` overload
///         and `unwrapRequester` view implemented by OpenZeppelin's `ERC7984ERC20Wrapper`.
interface IConfidentialERC20Wrapper is IERC7984ERC20Wrapper {
    function unwrap(address from, address to, euint64 amount) external returns (bytes32);

    function unwrapRequester(bytes32 unwrapRequestId) external view returns (address);
}

/// @title FixedExitBatcher
/// @notice Permissionless, ownerless pooled fixed-denomination exit batcher for ERC-7984 wrapped USDC.
/// @dev Serves three fixed public exit buckets: 10, 100, and 500 cUSDC (6 decimals).
///
///      Invalid-join safety:
///      OpenZeppelin ERC-7984 `confidentialTransferFrom` never reverts on insufficient balance — it silently
///      transfers encrypted 0. On `join`, this contract compares the actually pulled ciphertext against the
///      bucket denomination under FHE (`FHE.eq`), splits into `accepted` and `refund` via `FHE.select`,
///      immediately refunds invalid amounts in encrypted form, and accumulates ONLY `accepted` into
///      `batch.validTotal`. Because validity is encrypted during the open phase, all active joins count
///      toward the execution threshold (`BATCH_THRESHOLD = 4`): invalid joins can pad the join count (reducing
///      effective crowd size) but can NEVER receive underlying USDC or steal from honest participants.
///
///      Unwrap / finalize finality note:
///      Once `execute` calls `cToken.unwrap(address(this), address(this), validTotal)`, the confidential
///      tokens are burned by the wrapper and the underlying ERC-20 can ONLY be released by calling
///      `finalizeUnwrap` with a valid Zama KMS public decryption proof. `execute` immediately advances
///      `currentBatchId[bucketId]` so a pending batch never blocks subsequent batches, and `finalize` is
///      fully permissionless with no expiry so anyone can submit the KMS proofs whenever available.
///      Even if a third party calls `cToken.finalizeUnwrap` directly before `FixedExitBatcher.finalize`,
///      `finalize` still verifies the KMS signatures for both the unwrap handle and slot validities and
///      distributes the already-received underlying USDC to valid `exitRecipient` addresses.
contract FixedExitBatcher is ZamaBscConfig, ReentrancyGuard {
    using SafeERC20 for IERC20;

    enum BatchState {
        Open,
        Executing,
        Finalized,
        Cancelled
    }

    struct Slot {
        address joiner;
        address exitRecipient;
        euint64 accepted;
        ebool valid;
        bool reclaimed;
    }

    struct Batch {
        BatchState state;
        uint64 deadline;
        uint64 executedAt;
        bytes32 unwrapRequestId;
        euint64 validTotal;
        uint256 finalizedValidCount;
        Slot[] slots;
    }

    /// @notice Number of fixed-size exit buckets served by this contract.
    uint8 public constant BUCKET_COUNT = 3;

    /// @notice Bucket 0 denomination: 10 cUSDC (6 decimals).
    uint64 public constant BUCKET_0_DENOM = 10_000_000;

    /// @notice Bucket 1 denomination: 100 cUSDC (6 decimals).
    uint64 public constant BUCKET_1_DENOM = 100_000_000;

    /// @notice Bucket 2 denomination: 500 cUSDC (6 decimals).
    uint64 public constant BUCKET_2_DENOM = 500_000_000;

    /// @notice Active join count that unlocks immediate permissionless execution before deadline.
    uint256 public constant BATCH_THRESHOLD = 4;

    /// @notice Minimum active joins required to execute once a batch's deadline has passed.
    uint256 public constant MIN_DEADLINE_EXECUTION = 2;

    /// @notice Maximum active slots permitted in a single batch (bounds execute/finalize gas & HCU).
    uint256 public constant MAX_SLOTS_PER_BATCH = 16;

    /// @notice Batch open window starting from the first active join in a batch.
    uint64 public constant BATCH_DURATION = 1 hours;

    /// @notice Wrapped confidential ERC-7984 token (e.g. cUSDCMock on BSC Testnet).
    IConfidentialERC20Wrapper public immutable cToken;

    /// @notice Underlying public ERC-20 token returned by `cToken.underlying()` (e.g. USDCMock).
    IERC20 public immutable underlying;

    /// @notice Conversion rate returned by `cToken.rate()` (1 for 6-decimal USDC).
    uint256 public immutable wrapperRate;

    /// @notice Current open batch ID for each bucket.
    mapping(uint8 bucketId => uint256) public currentBatchId;

    mapping(uint8 bucketId => mapping(uint256 batchId => Batch)) private _batches;

    /// @dev 1-based index into `batch.slots` (0 means `joiner` has no active slot in this batch).
    mapping(uint8 bucketId => mapping(uint256 batchId => mapping(address joiner => uint256)))
        private _slotIndexPlusOne;

    /// @dev Events carry bucket IDs, batch IDs, addresses, counts, deadlines, and opaque handles only —
    ///      never plaintext confidential balances or private transfer amounts. Underlying ERC-20 exit payouts
    ///      at finalize time are public by nature (fixed bucket denomination).
    event BatchJoined(
        uint8 indexed bucketId,
        uint256 indexed batchId,
        address indexed joiner,
        address exitRecipient,
        uint256 participantCount,
        uint64 deadline
    );
    event BatchLeft(
        uint8 indexed bucketId,
        uint256 indexed batchId,
        address indexed joiner,
        uint256 participantCount
    );
    event BatchCancelled(uint8 indexed bucketId, uint256 indexed batchId, uint256 participantCount);
    event BatchReclaimed(uint8 indexed bucketId, uint256 indexed batchId, address indexed joiner);
    event BatchExecuted(
        uint8 indexed bucketId,
        uint256 indexed batchId,
        bytes32 unwrapRequestId,
        uint256 participantCount
    );
    event BatchFinalized(
        uint8 indexed bucketId,
        uint256 indexed batchId,
        uint256 validCount,
        uint256 totalSlots
    );

    error ZeroAddress();
    error InvalidRate();
    error InvalidBucket(uint8 bucketId);
    error DuplicateJoiner(uint8 bucketId, uint256 batchId, address joiner);
    error BatchFull(uint8 bucketId, uint256 batchId);
    error BatchNotOpen(uint8 bucketId, uint256 batchId);
    error BatchNotReady(uint8 bucketId, uint256 batchId);
    error BatchNotExecuting(uint8 bucketId, uint256 batchId);
    error BatchNotCancelled(uint8 bucketId, uint256 batchId);
    error DeadlineNotReached(uint8 bucketId, uint256 batchId, uint64 deadline);
    error BatchCanExecute(uint8 bucketId, uint256 batchId);
    error NotInBatch(uint8 bucketId, uint256 batchId, address account);
    error AlreadyReclaimed(uint8 bucketId, uint256 batchId, address account);
    error InvalidValidityLength(uint256 expected, uint256 actual);
    error AccountingMismatch(uint256 expectedTotal, uint256 cleartextTotal);
    error InsufficientUnwrappedFunds(uint256 expectedUnderlying, uint256 actualUnderlying);

    constructor(IConfidentialERC20Wrapper cToken_) {
        if (address(cToken_) == address(0)) revert ZeroAddress();
        address underlyingAddr = cToken_.underlying();
        if (underlyingAddr == address(0)) revert ZeroAddress();
        uint256 rate_ = cToken_.rate();
        if (rate_ == 0) revert InvalidRate();

        cToken = cToken_;
        underlying = IERC20(underlyingAddr);
        wrapperRate = rate_;
    }

    // ------------------------------------------------------------------ bucket config

    /// @notice Returns the fixed 6-decimal denomination for `bucketId` (0: 10, 1: 100, 2: 500 cUSDC).
    function bucketDenomination(uint8 bucketId) public pure returns (uint64) {
        if (bucketId == 0) return BUCKET_0_DENOM;
        if (bucketId == 1) return BUCKET_1_DENOM;
        if (bucketId == 2) return BUCKET_2_DENOM;
        revert InvalidBucket(bucketId);
    }

    // ------------------------------------------------------------------ join / leave

    /// @notice Joins the current open batch for `bucketId` and designates `exitRecipient` for the public USDC payout.
    /// @dev Caller must first approve this contract as an ERC-7984 operator via `cToken.setOperator(address(this), until)`.
    ///      Underfunded or wrong-amount joins do not revert (per ERC-7984); instead they are immediately refunded
    ///      in encrypted form and marked invalid under FHE so they receive 0 underlying USDC on finalization.
    ///      If the current batch expired with fewer than `MIN_DEADLINE_EXECUTION` joins, it is automatically
    ///      cancelled and rolled over so stale solo joins never block the bucket.
    function join(
        uint8 bucketId,
        address exitRecipient,
        externalEuint64 encAmount,
        bytes calldata inputProof
    ) external nonReentrant returns (uint256 batchId) {
        uint64 denom = bucketDenomination(bucketId);
        if (exitRecipient == address(0)) revert ZeroAddress();

        batchId = currentBatchId[bucketId];
        Batch storage batch = _batches[bucketId][batchId];

        // Auto-cancel a stale expired batch that cannot execute (< 2 joins) so new joiners are never blocked.
        if (
            batch.state == BatchState.Open &&
            batch.deadline != 0 &&
            block.timestamp >= batch.deadline &&
            batch.slots.length < MIN_DEADLINE_EXECUTION
        ) {
            batch.state = BatchState.Cancelled;
            currentBatchId[bucketId] = batchId + 1;
            emit BatchCancelled(bucketId, batchId, batch.slots.length);

            batchId = batchId + 1;
            batch = _batches[bucketId][batchId];
        }

        if (batch.state != BatchState.Open) revert BatchNotOpen(bucketId, batchId);
        if (_slotIndexPlusOne[bucketId][batchId][msg.sender] != 0) {
            revert DuplicateJoiner(bucketId, batchId, msg.sender);
        }
        if (batch.slots.length >= MAX_SLOTS_PER_BATCH) revert BatchFull(bucketId, batchId);

        (euint64 accepted, ebool valid, euint64 refund) = _pullAndValidate(denom, encAmount, inputProof);

        // Accumulate ONLY validated accepted amounts into the batch unwrap total.
        if (FHE.isInitialized(batch.validTotal)) {
            batch.validTotal = FHE.add(batch.validTotal, accepted);
        } else {
            batch.validTotal = accepted;
        }
        FHE.allowThis(batch.validTotal);

        // Record slot state before refund transfer.
        if (batch.deadline == 0) {
            batch.deadline = uint64(block.timestamp) + BATCH_DURATION;
        }
        batch.slots.push(
            Slot({
                joiner: msg.sender,
                exitRecipient: exitRecipient,
                accepted: accepted,
                valid: valid,
                reclaimed: false
            })
        );
        uint256 count = batch.slots.length;
        _slotIndexPlusOne[bucketId][batchId][msg.sender] = count;

        // Immediately refund invalid joins in encrypted form (encrypted 0 for valid joins).
        FHE.allowTransient(refund, address(cToken));
        cToken.confidentialTransfer(msg.sender, refund);

        emit BatchJoined(bucketId, batchId, msg.sender, exitRecipient, count, batch.deadline);
    }

    function _pullAndValidate(
        uint64 denom,
        externalEuint64 encAmount,
        bytes calldata inputProof
    ) private returns (euint64 accepted, ebool valid, euint64 refund) {
        euint64 requested = FHE.fromExternal(encAmount, inputProof);
        FHE.allowTransient(requested, address(cToken));
        euint64 pulled = cToken.confidentialTransferFrom(msg.sender, address(this), requested);

        // Validate exact denomination under FHE (defeats silent-0 underfunded transfers and wrong amounts).
        valid = FHE.eq(pulled, FHE.asEuint64(denom));
        euint64 zero = FHE.asEuint64(0);
        accepted = FHE.select(valid, pulled, zero);
        refund = FHE.select(valid, zero, pulled);

        FHE.allowThis(accepted);
        FHE.allow(accepted, msg.sender);
        FHE.allowThis(valid);
        FHE.allow(valid, msg.sender);
    }

    /// @notice Leaves the current open batch before execution and refunds the caller's encrypted `accepted` cUSDC.
    function leave(uint8 bucketId) external nonReentrant returns (uint256 batchId) {
        bucketDenomination(bucketId);
        batchId = currentBatchId[bucketId];
        Batch storage batch = _batches[bucketId][batchId];
        if (batch.state != BatchState.Open) revert BatchNotOpen(bucketId, batchId);

        uint256 idxPlusOne = _slotIndexPlusOne[bucketId][batchId][msg.sender];
        if (idxPlusOne == 0) revert NotInBatch(bucketId, batchId, msg.sender);

        uint256 idx = idxPlusOne - 1;
        euint64 refundAmount = batch.slots[idx].accepted;

        // Subtract caller's accepted amount from the batch total (always <= batch.validTotal).
        batch.validTotal = FHE.sub(batch.validTotal, refundAmount);
        FHE.allowThis(batch.validTotal);

        // Swap-and-pop to keep active slots compact and prevent join/leave array bloat.
        uint256 lastIdx = batch.slots.length - 1;
        if (idx != lastIdx) {
            Slot storage moved = batch.slots[lastIdx];
            batch.slots[idx] = moved;
            _slotIndexPlusOne[bucketId][batchId][moved.joiner] = idx + 1;
        }
        batch.slots.pop();
        delete _slotIndexPlusOne[bucketId][batchId][msg.sender];

        if (batch.slots.length == 0) {
            batch.deadline = 0;
        }

        FHE.allowTransient(refundAmount, address(cToken));
        cToken.confidentialTransfer(msg.sender, refundAmount);

        emit BatchLeft(bucketId, batchId, msg.sender, batch.slots.length);
    }

    // -------------------------------------------------------------- cancel / reclaim

    /// @notice Permissionlessly cancels an expired open batch that has fewer than `MIN_DEADLINE_EXECUTION` joins
    ///         and opens the next batch for `bucketId`.
    function cancelExpiredBatch(uint8 bucketId) external nonReentrant returns (uint256 batchId) {
        bucketDenomination(bucketId);
        batchId = currentBatchId[bucketId];
        Batch storage batch = _batches[bucketId][batchId];
        if (batch.state != BatchState.Open) revert BatchNotOpen(bucketId, batchId);
        if (batch.deadline == 0 || block.timestamp < batch.deadline) {
            revert DeadlineNotReached(bucketId, batchId, batch.deadline);
        }
        if (batch.slots.length >= MIN_DEADLINE_EXECUTION) {
            revert BatchCanExecute(bucketId, batchId);
        }

        batch.state = BatchState.Cancelled;
        currentBatchId[bucketId] = batchId + 1;

        emit BatchCancelled(bucketId, batchId, batch.slots.length);
    }

    /// @notice Reclaims the caller's encrypted `accepted` cUSDC from a cancelled batch.
    /// @dev If the batch is still marked `Open` but its deadline passed with fewer than `MIN_DEADLINE_EXECUTION`
    ///      joins, this function cancels and rolls over the batch automatically before refunding the caller.
    function reclaim(uint8 bucketId, uint256 batchId) external nonReentrant {
        bucketDenomination(bucketId);
        Batch storage batch = _batches[bucketId][batchId];

        if (batch.state == BatchState.Open) {
            if (
                batchId == currentBatchId[bucketId] &&
                batch.deadline != 0 &&
                block.timestamp >= batch.deadline &&
                batch.slots.length < MIN_DEADLINE_EXECUTION
            ) {
                batch.state = BatchState.Cancelled;
                currentBatchId[bucketId] = batchId + 1;
                emit BatchCancelled(bucketId, batchId, batch.slots.length);
            } else {
                revert BatchNotCancelled(bucketId, batchId);
            }
        } else if (batch.state != BatchState.Cancelled) {
            revert BatchNotCancelled(bucketId, batchId);
        }

        uint256 idxPlusOne = _slotIndexPlusOne[bucketId][batchId][msg.sender];
        if (idxPlusOne == 0) revert NotInBatch(bucketId, batchId, msg.sender);

        Slot storage slot = batch.slots[idxPlusOne - 1];
        if (slot.reclaimed) revert AlreadyReclaimed(bucketId, batchId, msg.sender);

        // Effects before interaction.
        slot.reclaimed = true;

        FHE.allowTransient(slot.accepted, address(cToken));
        cToken.confidentialTransfer(msg.sender, slot.accepted);

        emit BatchReclaimed(bucketId, batchId, msg.sender);
    }

    // ------------------------------------------------------------- execute / finalize

    /// @notice Permissionlessly starts unwrapping the current open batch once either:
    ///         - active joins >= `BATCH_THRESHOLD` (4), OR
    ///         - batch deadline has passed AND active joins >= `MIN_DEADLINE_EXECUTION` (2).
    /// @dev Calls `cToken.unwrap(address(this), address(this), validTotal)`, marks each slot's encrypted
    ///      `valid` flag publicly decryptable, and immediately opens `batchId + 1` for new joins.
    function execute(uint8 bucketId) external nonReentrant returns (uint256 batchId, bytes32 unwrapRequestId) {
        bucketDenomination(bucketId);
        batchId = currentBatchId[bucketId];
        Batch storage batch = _batches[bucketId][batchId];
        if (batch.state != BatchState.Open) revert BatchNotOpen(bucketId, batchId);

        uint256 count = batch.slots.length;
        bool thresholdMet = count >= BATCH_THRESHOLD;
        bool deadlineMet = batch.deadline != 0 && block.timestamp >= batch.deadline && count >= MIN_DEADLINE_EXECUTION;
        if (!thresholdMet && !deadlineMet) revert BatchNotReady(bucketId, batchId);

        // Effects: lock batch into Executing and roll over bucket immediately.
        batch.state = BatchState.Executing;
        batch.executedAt = uint64(block.timestamp);
        currentBatchId[bucketId] = batchId + 1;

        // Make each slot's encrypted validity flag publicly decryptable for `finalize`.
        for (uint256 i = 0; i < count; ++i) {
            FHE.makePubliclyDecryptable(batch.slots[i].valid);
        }

        // Request confidential-to-public unwrap of ONLY the validated aggregate total.
        FHE.allowTransient(batch.validTotal, address(cToken));
        unwrapRequestId = cToken.unwrap(address(this), address(this), batch.validTotal);
        batch.unwrapRequestId = unwrapRequestId;

        emit BatchExecuted(bucketId, batchId, unwrapRequestId, count);
    }

    /// @notice Permissionlessly finalizes an executing batch using Zama KMS public decryption proofs,
    ///         releasing `bucketDenomination(bucketId) * wrapperRate` underlying ERC-20 strictly to each
    ///         verified valid slot's `exitRecipient`.
    /// @param bucketId Bucket index (0, 1, or 2).
    /// @param batchId Batch ID that was executed.
    /// @param cleartextTotal Decrypted cleartext value of `batch.unwrapRequestId` (in cToken units).
    /// @param unwrapDecryptionProof KMS public decryption proof for `batch.unwrapRequestId`.
    /// @param slotValids Decrypted booleans matching `batch.slots[0..n-1].valid` in order.
    /// @param validityDecryptionProof KMS public decryption proof for `[slots[0].valid, ..., slots[n-1].valid]`.
    function finalize(
        uint8 bucketId,
        uint256 batchId,
        uint64 cleartextTotal,
        bytes calldata unwrapDecryptionProof,
        bool[] calldata slotValids,
        bytes calldata validityDecryptionProof
    ) external nonReentrant {
        uint64 denom = bucketDenomination(bucketId);
        Batch storage batch = _batches[bucketId][batchId];
        if (batch.state != BatchState.Executing) revert BatchNotExecuting(bucketId, batchId);

        uint256 count = batch.slots.length;
        if (slotValids.length != count) revert InvalidValidityLength(count, slotValids.length);

        // 1. Verify KMS signatures for all slot validity flags in exact slot order.
        uint256 validCount = _verifySlotValidities(batch.slots, slotValids, validityDecryptionProof);

        // 2. Enforce exact accounting invariant: cleartextTotal MUST equal validCount * denom.
        uint256 expectedTotal = validCount * uint256(denom);
        if (uint256(cleartextTotal) != expectedTotal) {
            revert AccountingMismatch(expectedTotal, cleartextTotal);
        }

        uint256 payoutPerValid = uint256(denom) * wrapperRate;

        // 3. Effects before external calls (prevents reentrancy and double finalization).
        batch.state = BatchState.Finalized;
        batch.finalizedValidCount = validCount;

        // 4. Finalize unwrap with cToken (or verify KMS signature directly if already finalized on cToken).
        _settleUnwrap(batch.unwrapRequestId, cleartextTotal, unwrapDecryptionProof, validCount * payoutPerValid);

        // 5. Distribute fixed underlying denomination strictly to valid slots' exitRecipient addresses.
        for (uint256 i = 0; i < count; ++i) {
            if (slotValids[i]) {
                underlying.safeTransfer(batch.slots[i].exitRecipient, payoutPerValid);
            }
        }

        emit BatchFinalized(bucketId, batchId, validCount, count);
    }

    function _verifySlotValidities(
        Slot[] storage slots,
        bool[] calldata slotValids,
        bytes calldata validityDecryptionProof
    ) private returns (uint256 validCount) {
        uint256 count = slots.length;
        bytes32[] memory validHandles = new bytes32[](count);
        bytes memory encodedValidities = new bytes(count * 32);

        for (uint256 i = 0; i < count; ++i) {
            validHandles[i] = ebool.unwrap(slots[i].valid);
            uint256 word = slotValids[i] ? 1 : 0;
            if (slotValids[i]) {
                unchecked {
                    ++validCount;
                }
            }
            assembly {
                mstore(add(add(encodedValidities, 32), mul(i, 32)), word)
            }
        }
        FHE.checkSignatures(validHandles, encodedValidities, validityDecryptionProof);
    }

    function _settleUnwrap(
        bytes32 requestId,
        uint64 cleartextTotal,
        bytes calldata unwrapDecryptionProof,
        uint256 expectedUnderlying
    ) private {
        if (cToken.unwrapRequester(requestId) != address(0)) {
            uint256 balanceBefore = underlying.balanceOf(address(this));
            cToken.finalizeUnwrap(requestId, cleartextTotal, unwrapDecryptionProof);
            uint256 received = underlying.balanceOf(address(this)) - balanceBefore;
            if (received < expectedUnderlying) {
                revert InsufficientUnwrappedFunds(expectedUnderlying, received);
            }
        } else {
            bytes32[] memory unwrapHandles = new bytes32[](1);
            unwrapHandles[0] = requestId;
            FHE.checkSignatures(unwrapHandles, abi.encode(cleartextTotal), unwrapDecryptionProof);
            uint256 available = underlying.balanceOf(address(this));
            if (available < expectedUnderlying) {
                revert InsufficientUnwrappedFunds(expectedUnderlying, available);
            }
        }
    }

    // ------------------------------------------------------------------------- views

    function getBatchSummary(
        uint8 bucketId,
        uint256 batchId
    )
        external
        view
        returns (
            BatchState state,
            uint64 denomination,
            uint64 deadline,
            uint64 executedAt,
            uint256 participantCount,
            bytes32 unwrapRequestId,
            uint256 finalizedValidCount
        )
    {
        denomination = bucketDenomination(bucketId);
        Batch storage batch = _batches[bucketId][batchId];
        return (
            batch.state,
            denomination,
            batch.deadline,
            batch.executedAt,
            batch.slots.length,
            batch.unwrapRequestId,
            batch.finalizedValidCount
        );
    }

    function getCurrentBatchSummary(
        uint8 bucketId
    )
        external
        view
        returns (
            uint256 batchId,
            BatchState state,
            uint64 denomination,
            uint64 deadline,
            uint256 participantCount,
            bool canExecuteNow,
            bool canCancelNow
        )
    {
        denomination = bucketDenomination(bucketId);
        batchId = currentBatchId[bucketId];
        Batch storage batch = _batches[bucketId][batchId];
        participantCount = batch.slots.length;
        state = batch.state;
        deadline = batch.deadline;

        bool deadlinePassed = deadline != 0 && block.timestamp >= deadline;
        canExecuteNow =
            state == BatchState.Open &&
            (participantCount >= BATCH_THRESHOLD || (deadlinePassed && participantCount >= MIN_DEADLINE_EXECUTION));
        canCancelNow = state == BatchState.Open && deadlinePassed && participantCount < MIN_DEADLINE_EXECUTION;
    }

    function getBatchSlots(
        uint8 bucketId,
        uint256 batchId
    )
        external
        view
        returns (
            address[] memory joiners,
            address[] memory exitRecipients,
            ebool[] memory validHandles,
            bool[] memory reclaimedFlags
        )
    {
        bucketDenomination(bucketId);
        Batch storage batch = _batches[bucketId][batchId];
        uint256 count = batch.slots.length;
        joiners = new address[](count);
        exitRecipients = new address[](count);
        validHandles = new ebool[](count);
        reclaimedFlags = new bool[](count);

        for (uint256 i = 0; i < count; ++i) {
            Slot storage slot = batch.slots[i];
            joiners[i] = slot.joiner;
            exitRecipients[i] = slot.exitRecipient;
            validHandles[i] = slot.valid;
            reclaimedFlags[i] = slot.reclaimed;
        }
    }

    function getSlotFor(
        uint8 bucketId,
        uint256 batchId,
        address joiner
    )
        external
        view
        returns (
            bool inBatch,
            address exitRecipient,
            euint64 acceptedHandle,
            ebool validHandle,
            bool reclaimed
        )
    {
        bucketDenomination(bucketId);
        uint256 idxPlusOne = _slotIndexPlusOne[bucketId][batchId][joiner];
        if (idxPlusOne == 0) {
            return (false, address(0), euint64.wrap(bytes32(0)), ebool.wrap(bytes32(0)), false);
        }
        Slot storage slot = _batches[bucketId][batchId].slots[idxPlusOne - 1];
        return (true, slot.exitRecipient, slot.accepted, slot.valid, slot.reclaimed);
    }

    function hasActiveSlot(uint8 bucketId, uint256 batchId, address joiner) external view returns (bool) {
        bucketDenomination(bucketId);
        return _slotIndexPlusOne[bucketId][batchId][joiner] != 0;
    }
}
