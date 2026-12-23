// SPDX-License-Identifier: MIT
pragma solidity 0.8.27;

import {FHE, ebool, euint64} from "@fhevm/solidity/lib/FHE.sol";
import {ZamaBscConfig} from "@fhevm/solidity/config/ZamaConfig.sol";
import {IERC7984} from "@openzeppelin/confidential-contracts/interfaces/IERC7984.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";

/// @title BalanceProofDesk
/// @notice One-bit live-balance proof against a fixed public ladder for a single named verifier.
/// @dev Security properties:
///      1. Live handle read: `proveBalance` ALWAYS reads `token.confidentialBalanceOf(msg.sender)` from the
///         configured ERC-7984 token and NEVER accepts a caller-supplied handle. This eliminates wrong-token
///         handle spoofing and stale-handle replay (any balance change mints a new handle in ERC-7984).
///      2. Explicit ACL grant: the subject must grant this contract permission on their current balance handle
///         via `ACL.allow(currentBalanceHandle, address(desk))`. If the handle is uninitialized, ungranted, or
///         stale, `FHE.isAllowed(bal, address(this))` is false and `proveBalance` reverts `NotGranted`.
///      3. Fresh handle blinding: `answer = raw ^ mask ^ mask` with `mask = FHE.randEbool()` guarantees a
///         distinct ciphertext handle per proof so identical queries do not share handles or leak constancy.
///      4. Anti-binary-search: fixed 7-rung ladder, 1-day rolling cooldown per `(subject, verifier)`, and a
///         rolling 24-hour cap of 3 proofs per `subject` across all verifiers.
contract BalanceProofDesk is ZamaBscConfig, ReentrancyGuard {
    struct BalanceProof {
        address subject;
        address verifier;
        uint8 rung;
        uint64 provenAt;
        ebool answer;
    }

    uint8 public constant RUNGS = 7;
    uint64 public constant COOLDOWN = 1 days;
    uint16 public constant MAX_PROOFS_PER_WINDOW = 3;

    IERC7984 public immutable token;

    uint256 public proofCount;
    mapping(uint256 proofId => BalanceProof) private _proofs;
    mapping(address subject => mapping(address verifier => uint64)) private _lastProof;
    /// @dev Ring buffer of the last `MAX_PROOFS_PER_WINDOW` proof timestamps per subject (rolling 24h cap).
    mapping(address subject => mapping(uint16 slot => uint64)) private _ring;
    mapping(address subject => uint16) private _head;
    mapping(address subject => uint256[]) private _bySubject;
    mapping(address verifier => uint256[]) private _byVerifier;

    /// @dev Events carry IDs, addresses, and rung index only — never balance handles or cleartext booleans.
    event BalanceProven(uint256 indexed proofId, address indexed subject, address indexed verifier, uint8 rung);

    error ZeroAddress();
    error SelfVerification();
    error BadRung(uint8 rung);
    error NotGranted(bytes32 balanceHandle);
    error VerifierCooldown(address subject, address verifier, uint64 availableAt);
    error SubjectRateLimit(address subject, uint64 availableAt);
    error UnknownProof(uint256 proofId);

    constructor(IERC7984 token_) {
        if (address(token_) == address(0)) revert ZeroAddress();
        token = token_;
    }

    // ------------------------------------------------------------------------ ladder

    /// @notice Fixed public thresholds (6-decimal token units): 100, 250, 500, 1,000, 2,500, 5,000, 10,000.
    function ladder(uint8 rung) public pure returns (uint64) {
        if (rung == 0) return 100e6;
        if (rung == 1) return 250e6;
        if (rung == 2) return 500e6;
        if (rung == 3) return 1_000e6;
        if (rung == 4) return 2_500e6;
        if (rung == 5) return 5_000e6;
        if (rung == 6) return 10_000e6;
        revert BadRung(rung);
    }

    // ------------------------------------------------------------------------- prove

    /// @notice Proves to `verifier` whether `msg.sender`'s live balance on `token` is `>= ladder(rung)`.
    /// @dev Caller must first grant this contract ACL permission on `token.confidentialBalanceOf(msg.sender)`.
    function proveBalance(
        address verifier,
        uint8 rung
    ) external nonReentrant returns (uint256 proofId, ebool answer) {
        if (verifier == address(0)) revert ZeroAddress();
        if (verifier == msg.sender) revert SelfVerification();
        if (rung >= RUNGS) revert BadRung(rung);

        // Read live handle directly from the configured ERC-7984 token (never caller-supplied).
        euint64 bal = token.confidentialBalanceOf(msg.sender);
        if (!FHE.isInitialized(bal) || !FHE.isAllowed(bal, address(this))) {
            revert NotGranted(euint64.unwrap(bal));
        }

        uint64 nowTs = uint64(block.timestamp);
        uint64 last = _lastProof[msg.sender][verifier];
        if (last != 0 && nowTs < last + COOLDOWN) {
            revert VerifierCooldown(msg.sender, verifier, last + COOLDOWN);
        }

        uint16 head = _head[msg.sender];
        uint64 oldest = _ring[msg.sender][head];
        if (oldest != 0 && nowTs < oldest + COOLDOWN) {
            revert SubjectRateLimit(msg.sender, oldest + COOLDOWN);
        }

        // Effects before FHE operations.
        _lastProof[msg.sender][verifier] = nowTs;
        _ring[msg.sender][head] = nowTs;
        _head[msg.sender] = (head + 1) % MAX_PROOFS_PER_WINDOW;

        ebool raw = FHE.ge(bal, ladder(rung));
        ebool mask = FHE.randEbool();
        answer = FHE.xor(FHE.xor(raw, mask), mask);

        FHE.allowThis(answer);
        FHE.allow(answer, msg.sender);
        FHE.allow(answer, verifier);

        proofId = ++proofCount;
        _proofs[proofId] = BalanceProof({
            subject: msg.sender,
            verifier: verifier,
            rung: rung,
            provenAt: nowTs,
            answer: answer
        });
        _bySubject[msg.sender].push(proofId);
        _byVerifier[verifier].push(proofId);

        emit BalanceProven(proofId, msg.sender, verifier, rung);
    }

    // ------------------------------------------------------------------------- views

    function proofOf(uint256 proofId) external view returns (BalanceProof memory) {
        if (proofId == 0 || proofId > proofCount) revert UnknownProof(proofId);
        return _proofs[proofId];
    }

    /// @notice Returns the subject's current balance handle on `token` so the client can call `ACL.allow(handle, desk)`.
    function currentBalanceHandle(address subject) external view returns (bytes32) {
        return euint64.unwrap(token.confidentialBalanceOf(subject));
    }

    /// @notice True if `subject`'s current live balance handle is initialized and granted to this desk.
    function isBalanceGranted(address subject) external view returns (bool) {
        euint64 bal = token.confidentialBalanceOf(subject);
        return FHE.isInitialized(bal) && FHE.isAllowed(bal, address(this));
    }

    function verifierAvailableAt(address subject, address verifier) external view returns (uint64) {
        uint64 last = _lastProof[subject][verifier];
        return last == 0 ? 0 : last + COOLDOWN;
    }

    function subjectAvailableAt(address subject) external view returns (uint64) {
        uint64 oldest = _ring[subject][_head[subject]];
        return oldest == 0 ? 0 : oldest + COOLDOWN;
    }

    function recentProofCount(address subject) external view returns (uint16 count) {
        for (uint16 i = 0; i < MAX_PROOFS_PER_WINDOW; ++i) {
            uint64 ts = _ring[subject][i];
            if (ts != 0 && block.timestamp < uint256(ts) + COOLDOWN) {
                ++count;
            }
        }
    }

    function proofCountOfSubject(address subject) external view returns (uint256) {
        return _bySubject[subject].length;
    }

    function proofCountOfVerifier(address verifier) external view returns (uint256) {
        return _byVerifier[verifier].length;
    }

    function proofIdsOfSubject(address subject, uint256 skip, uint256 count) external view returns (uint256[] memory) {
        return _page(_bySubject[subject], skip, count);
    }

    function proofIdsOfVerifier(
        address verifier,
        uint256 skip,
        uint256 count
    ) external view returns (uint256[] memory) {
        return _page(_byVerifier[verifier], skip, count);
    }

    function _page(uint256[] storage ids, uint256 skip, uint256 count) private view returns (uint256[] memory out) {
        uint256 n = ids.length;
        if (skip >= n) return new uint256[](0);
        uint256 take = n - skip < count ? n - skip : count;
        out = new uint256[](take);
        for (uint256 i = 0; i < take; ++i) {
            out[i] = ids[n - 1 - skip - i];
        }
    }
}
