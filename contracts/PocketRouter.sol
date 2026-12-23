// SPDX-License-Identifier: MIT
pragma solidity 0.8.27;

import {FHE, euint64, externalEuint64} from "@fhevm/solidity/lib/FHE.sol";
import {ZamaBscConfig} from "@fhevm/solidity/config/ZamaConfig.sol";
import {IERC7984} from "@openzeppelin/confidential-contracts/interfaces/IERC7984.sol";
import {ECDSA} from "@openzeppelin/contracts/utils/cryptography/ECDSA.sol";
import {EIP712} from "@openzeppelin/contracts/utils/cryptography/EIP712.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";

/// @title PocketRouter
/// @notice Confidential payment router with private receipts, 3-leg decoy sends, and signature-bound claim links.
/// @dev Accountant view scoping:
///      All transfer receipts are stored inside this contract with persistent `FHE.allowThis(amount)` plus
///      `FHE.allow(amount, from)` and `FHE.allow(amount, to)`. Because Zama's ACL delegation
///      (`ACL.delegateForUserDecryption(accountant, address(router), expirationDate)`) is scoped to
///      `(delegator, contractAddress)`, a user can delegate decryption rights for `PocketRouter` to an
///      accountant with a time-limited expiry. The accountant can decrypt only receipts recorded in
///      `PocketRouter` where the user is allowed, NEVER the user's ERC-7984 token balance handles
///      (which live in the token contract context), and NEVER gains spending permissions.
contract PocketRouter is ZamaBscConfig, EIP712, ReentrancyGuard {
    struct Receipt {
        address from;
        address to;
        euint64 amount;
        uint64 timestamp;
        bytes32 memoHash;
    }

    struct ClaimLink {
        address sender;
        bytes32 secretHash;
        euint64 amount;
        uint64 createdAt;
        uint64 expiresAt;
        bool claimed;
        bool reclaimed;
        address claimedBy;
    }

    struct OpenClaimLink {
        address sender;
        address claimSigner;
        uint64 expiresAt;
        bool claimed;
        bool reclaimed;
        euint64 amount;
    }

    /// @notice Maximum lifetime allowed for a claim link.
    uint64 public constant MAX_LINK_TTL = 90 days;

    /// @notice EIP-712 typehash binding linkId, recipient, secret, recipient nonce, and signature deadline.
    bytes32 public constant CLAIM_TYPEHASH =
        keccak256("ClaimLink(uint256 linkId,address recipient,bytes32 secret,uint256 nonce,uint64 deadline)");

    /// @notice EIP-712 typehash binding openLinkId, recipient, and signature deadline for open bearer claim links.
    bytes32 public constant OPEN_CLAIM_TYPEHASH =
        keccak256("OpenClaimLink(uint256 openLinkId,address recipient,uint64 deadline)");

    /// @notice Underlying ERC-7984 confidential token (e.g. cUSDCMock on BSC Testnet).
    IERC7984 public immutable token;

    uint256 public receiptCount;
    mapping(uint256 receiptId => Receipt) private _receipts;
    mapping(address account => uint256[]) private _receiptsByAccount;

    uint256 public linkCount;
    mapping(uint256 linkId => ClaimLink) private _links;
    mapping(address recipient => uint256) public claimNonces;

    uint256 public nextOpenLinkId;
    mapping(uint256 => OpenClaimLink) private _openClaimLinks;

    /// @dev Events carry IDs, addresses, timestamps, and opaque memo hashes only — never amounts or secrets.
    event PrivateSent(uint256 indexed receiptId, address indexed from, address indexed to, bytes32 memoHash);
    event DecoyBatchSent(address indexed from, uint256[3] receiptIds);
    event ClaimLinkCreated(uint256 indexed linkId, address indexed sender, uint64 expiresAt);
    event ClaimLinkClaimed(
        uint256 indexed linkId,
        address indexed recipient,
        address indexed relayer,
        uint256 receiptId
    );
    event ClaimLinkReclaimed(uint256 indexed linkId, address indexed sender);
    event OpenClaimLinkCreated(
        uint256 indexed openLinkId,
        address indexed sender,
        address indexed claimSigner,
        uint64 expiresAt
    );
    event OpenClaimLinkClaimed(
        uint256 indexed openLinkId,
        address indexed recipient,
        address indexed relayer,
        uint256 receiptId
    );
    event OpenClaimLinkReclaimed(uint256 indexed openLinkId, address indexed sender);

    error ZeroAddress();
    error SelfTransfer();
    error DuplicateRecipient();
    error UnknownReceipt(uint256 receiptId);
    error InvalidSecretHash();
    error InvalidTtl();
    error UnknownLink(uint256 linkId);
    error LinkAlreadyClaimed(uint256 linkId);
    error LinkAlreadyReclaimed(uint256 linkId);
    error LinkExpired(uint256 linkId);
    error LinkNotExpired(uint256 linkId);
    error SignatureExpired(uint64 deadline);
    error InvalidSecret();
    error InvalidSignature();
    error NotLinkSender();

    constructor(IERC7984 token_) EIP712("PocketRouter", "1") {
        if (address(token_) == address(0)) revert ZeroAddress();
        token = token_;
    }

    // ------------------------------------------------------------------ private send

    /// @notice Transfers an encrypted amount from `msg.sender` to `to` and records a receipt.
    /// @dev Caller must have granted this router operator permission via `token.setOperator(address(this), until)`.
    ///      `confidentialTransferFrom` only grants the operator transient ACL access to the transferred handle;
    ///      we persist access via `FHE.allowThis`, `FHE.allow(..., from)`, and `FHE.allow(..., to)`.
    function sendPrivate(
        address to,
        externalEuint64 encAmount,
        bytes calldata inputProof,
        bytes32 memoHash
    ) external nonReentrant returns (uint256 receiptId) {
        if (to == address(0)) revert ZeroAddress();
        if (to == msg.sender) revert SelfTransfer();

        euint64 amount = FHE.fromExternal(encAmount, inputProof);
        FHE.allowTransient(amount, address(token));
        euint64 transferred = token.confidentialTransferFrom(msg.sender, to, amount);

        receiptId = _recordReceipt(msg.sender, to, transferred, memoHash);
    }

    // -------------------------------------------------------------------- decoy send

    /// @notice Executes 3 confidential transfers in an identical loop (typically 1 real + 2 encrypted zeros)
    ///         sharing a single input proof, recording identical-shape receipts and events for every leg.
    function sendWithDecoys(
        address[3] calldata recipients,
        externalEuint64[3] calldata encAmounts,
        bytes calldata inputProof
    ) external nonReentrant returns (uint256[3] memory receiptIds) {
        if (
            recipients[0] == recipients[1] ||
            recipients[0] == recipients[2] ||
            recipients[1] == recipients[2]
        ) {
            revert DuplicateRecipient();
        }

        for (uint256 i = 0; i < 3; ++i) {
            address recipient = recipients[i];
            if (recipient == address(0)) revert ZeroAddress();
            if (recipient == msg.sender) revert SelfTransfer();

            euint64 amount = FHE.fromExternal(encAmounts[i], inputProof);
            FHE.allowTransient(amount, address(token));
            euint64 transferred = token.confidentialTransferFrom(msg.sender, recipient, amount);

            receiptIds[i] = _recordReceipt(msg.sender, recipient, transferred, bytes32(0));
        }

        emit DecoyBatchSent(msg.sender, receiptIds);
    }

    // ------------------------------------------------------------------- claim links

    /// @notice Escrows encrypted tokens in the router behind a recipient-bound `secretHash`.
    /// @dev `secretHash` must be computed as `keccak256(abi.encode(secret, intendedRecipient))`
    ///      (see `computeSecretHash`). Binding the intended recipient inside the salted hash hides the
    ///      recipient on-chain at creation time while ensuring a mempool observer who extracts `secret`
    ///      from claim calldata cannot redirect the funds even by signing with their own key.
    function createClaimLink(
        bytes32 secretHash,
        externalEuint64 encAmount,
        bytes calldata inputProof,
        uint64 ttl
    ) external nonReentrant returns (uint256 linkId) {
        if (secretHash == bytes32(0)) revert InvalidSecretHash();
        if (ttl == 0 || ttl > MAX_LINK_TTL) revert InvalidTtl();

        euint64 amount = FHE.fromExternal(encAmount, inputProof);
        FHE.allowTransient(amount, address(token));
        euint64 escrowed = token.confidentialTransferFrom(msg.sender, address(this), amount);

        // Persist router and sender ACL on the escrowed ciphertext so claim/reclaim and sender reads work.
        FHE.allowThis(escrowed);
        FHE.allow(escrowed, msg.sender);

        uint64 nowTs = uint64(block.timestamp);
        uint64 expiresAt = nowTs + ttl;

        linkId = ++linkCount;
        _links[linkId] = ClaimLink({
            sender: msg.sender,
            secretHash: secretHash,
            amount: escrowed,
            createdAt: nowTs,
            expiresAt: expiresAt,
            claimed: false,
            reclaimed: false,
            claimedBy: address(0)
        });

        emit ClaimLinkCreated(linkId, msg.sender, expiresAt);
    }

    /// @notice Direct claim by the recipient, presenting the secret and their EIP-712 signature.
    function claim(
        uint256 linkId,
        bytes32 secret,
        uint64 deadline,
        bytes calldata signature
    ) external nonReentrant returns (uint256 receiptId) {
        return _claim(linkId, secret, msg.sender, deadline, signature);
    }

    /// @notice Relayed claim: any third party pays gas and submits the recipient's EIP-712 signature;
    ///         funds are transferred strictly to `recipient` (verified to equal the signature's signer).
    function claimFor(
        uint256 linkId,
        bytes32 secret,
        address recipient,
        uint64 deadline,
        bytes calldata signature
    ) external nonReentrant returns (uint256 receiptId) {
        return _claim(linkId, secret, recipient, deadline, signature);
    }

    /// @notice Returns escrowed funds to the original sender after the claim link expires.
    function reclaimExpired(uint256 linkId) external nonReentrant {
        if (linkId == 0 || linkId > linkCount) revert UnknownLink(linkId);
        ClaimLink storage link = _links[linkId];
        if (link.sender != msg.sender) revert NotLinkSender();
        if (link.claimed) revert LinkAlreadyClaimed(linkId);
        if (link.reclaimed) revert LinkAlreadyReclaimed(linkId);
        if (block.timestamp <= link.expiresAt) revert LinkNotExpired(linkId);

        // Effects before interaction.
        link.reclaimed = true;

        FHE.allowTransient(link.amount, address(token));
        token.confidentialTransfer(link.sender, link.amount);

        emit ClaimLinkReclaimed(linkId, link.sender);
    }

    // -------------------------------------------------------------- open claim links

    /// @notice Escrows encrypted tokens behind an ephemeral public `claimSigner` address (bearer link).
    /// @dev No recipient address is needed at link creation. The ephemeral private key lives only in the
    ///      shareable URL `#fragment` and signs `(openLinkId, recipient, deadline)` at claim time, preventing
    ///      mempool hijacking or relayer recipient-swapping without ever posting a raw secret on-chain.
    function createOpenClaimLink(
        address claimSigner,
        externalEuint64 encryptedAmount,
        bytes calldata inputProof,
        uint64 expiresAt
    ) external nonReentrant returns (uint256 openLinkId) {
        if (claimSigner == address(0)) revert ZeroAddress();
        if (uint256(expiresAt) <= block.timestamp || uint256(expiresAt) > block.timestamp + MAX_LINK_TTL) {
            revert InvalidTtl();
        }

        euint64 amount = FHE.fromExternal(encryptedAmount, inputProof);
        FHE.allowTransient(amount, address(token));
        euint64 transferred = token.confidentialTransferFrom(msg.sender, address(this), amount);

        // Persist router and sender ACL on the escrowed ciphertext so claim/reclaim and sender reads work.
        FHE.allowThis(transferred);
        FHE.allow(transferred, msg.sender);

        openLinkId = nextOpenLinkId++;
        _openClaimLinks[openLinkId] = OpenClaimLink({
            sender: msg.sender,
            claimSigner: claimSigner,
            expiresAt: expiresAt,
            claimed: false,
            reclaimed: false,
            amount: transferred
        });

        emit OpenClaimLinkCreated(openLinkId, msg.sender, claimSigner, expiresAt);
    }

    /// @notice Claims an open bearer link directly (`msg.sender == recipient`) or via a gasless relayer
    ///         (`msg.sender != recipient`) using an EIP-712 signature from the link's ephemeral `claimSigner`.
    function claimOpenLink(
        uint256 openLinkId,
        address recipient,
        uint64 deadline,
        bytes calldata signature
    ) external nonReentrant returns (uint256 receiptId) {
        OpenClaimLink storage link = _openClaimLinks[openLinkId];
        if (link.sender == address(0)) revert UnknownLink(openLinkId);
        if (link.claimed) revert LinkAlreadyClaimed(openLinkId);
        if (link.reclaimed) revert LinkAlreadyReclaimed(openLinkId);
        if (block.timestamp > link.expiresAt) revert LinkExpired(openLinkId);
        if (recipient == address(0)) revert ZeroAddress();
        if (block.timestamp > deadline) revert SignatureExpired(deadline);

        bytes32 digest = openClaimDigest(openLinkId, recipient, deadline);
        // OpenZeppelin ECDSA.tryRecover enforces low-s malleability protection and rejects address(0).
        (address recovered, ECDSA.RecoverError err, ) = ECDSA.tryRecover(digest, signature);
        if (err != ECDSA.RecoverError.NoError || recovered != link.claimSigner) revert InvalidSignature();

        // Effects before external token transfer.
        link.claimed = true;

        FHE.allowTransient(link.amount, address(token));
        euint64 transferred = token.confidentialTransfer(recipient, link.amount);

        receiptId = _recordReceipt(link.sender, recipient, transferred, bytes32(0));
        emit OpenClaimLinkClaimed(openLinkId, recipient, msg.sender, receiptId);
    }

    /// @notice Returns escrowed funds for an expired open claim link to its original sender.
    function reclaimExpiredOpenLink(uint256 openLinkId) external nonReentrant {
        OpenClaimLink storage link = _openClaimLinks[openLinkId];
        if (link.sender == address(0)) revert UnknownLink(openLinkId);
        if (link.sender != msg.sender) revert NotLinkSender();
        if (link.claimed) revert LinkAlreadyClaimed(openLinkId);
        if (link.reclaimed) revert LinkAlreadyReclaimed(openLinkId);
        if (block.timestamp <= link.expiresAt) revert LinkNotExpired(openLinkId);

        // Effects before interaction.
        link.reclaimed = true;

        FHE.allowTransient(link.amount, address(token));
        token.confidentialTransfer(link.sender, link.amount);

        emit OpenClaimLinkReclaimed(openLinkId, link.sender);
    }

    // ------------------------------------------------------------------------- views

    function receiptOf(uint256 receiptId) external view returns (Receipt memory) {
        if (receiptId == 0 || receiptId > receiptCount) revert UnknownReceipt(receiptId);
        return _receipts[receiptId];
    }

    function receiptCountOf(address account) external view returns (uint256) {
        return _receiptsByAccount[account].length;
    }

    /// @notice Paginates receipt IDs for `account`, newest first.
    function receiptIdsOf(address account, uint256 skip, uint256 count) external view returns (uint256[] memory out) {
        uint256[] storage ids = _receiptsByAccount[account];
        uint256 n = ids.length;
        if (skip >= n) return new uint256[](0);
        uint256 take = n - skip < count ? n - skip : count;
        out = new uint256[](take);
        for (uint256 i = 0; i < take; ++i) {
            out[i] = ids[n - 1 - skip - i];
        }
    }

    function linkOf(uint256 linkId) external view returns (ClaimLink memory) {
        if (linkId == 0 || linkId > linkCount) revert UnknownLink(linkId);
        return _links[linkId];
    }

    function getOpenClaimLink(
        uint256 openLinkId
    )
        external
        view
        returns (address sender, address claimSigner, uint64 expiresAt, bool claimed, bool reclaimed)
    {
        OpenClaimLink storage link = _openClaimLinks[openLinkId];
        if (link.sender == address(0)) revert UnknownLink(openLinkId);
        return (link.sender, link.claimSigner, link.expiresAt, link.claimed, link.reclaimed);
    }

    /// @notice Computes the recipient-bound secret hash expected by `createClaimLink`.
    function computeSecretHash(bytes32 secret, address recipient) external pure returns (bytes32) {
        return keccak256(abi.encode(secret, recipient));
    }

    /// @notice Computes the EIP-712 digest signed by `recipient` for `claim` / `claimFor`.
    function claimDigest(
        uint256 linkId,
        address recipient,
        bytes32 secret,
        uint256 nonce,
        uint64 deadline
    ) public view returns (bytes32) {
        bytes32 structHash = keccak256(abi.encode(CLAIM_TYPEHASH, linkId, recipient, secret, nonce, deadline));
        return _hashTypedDataV4(structHash);
    }

    /// @notice Computes the EIP-712 digest signed by `claimSigner` for `claimOpenLink`.
    function openClaimDigest(
        uint256 openLinkId,
        address recipient,
        uint64 deadline
    ) public view returns (bytes32) {
        bytes32 structHash = keccak256(abi.encode(OPEN_CLAIM_TYPEHASH, openLinkId, recipient, deadline));
        return _hashTypedDataV4(structHash);
    }

    function domainSeparator() external view returns (bytes32) {
        return _domainSeparatorV4();
    }

    // ---------------------------------------------------------------------- internal

    function _recordReceipt(
        address from,
        address to,
        euint64 transferred,
        bytes32 memoHash
    ) private returns (uint256 receiptId) {
        // Persist ACL handles for the router (required for accountant delegation scoped to PocketRouter),
        // sender, and recipient.
        FHE.allowThis(transferred);
        FHE.allow(transferred, from);
        FHE.allow(transferred, to);

        receiptId = ++receiptCount;
        _receipts[receiptId] = Receipt({
            from: from,
            to: to,
            amount: transferred,
            timestamp: uint64(block.timestamp),
            memoHash: memoHash
        });

        _receiptsByAccount[from].push(receiptId);
        if (to != from) {
            _receiptsByAccount[to].push(receiptId);
        }

        emit PrivateSent(receiptId, from, to, memoHash);
    }

    function _claim(
        uint256 linkId,
        bytes32 secret,
        address recipient,
        uint64 deadline,
        bytes calldata signature
    ) private returns (uint256 receiptId) {
        if (linkId == 0 || linkId > linkCount) revert UnknownLink(linkId);
        if (recipient == address(0)) revert ZeroAddress();

        ClaimLink storage link = _links[linkId];
        if (link.claimed) revert LinkAlreadyClaimed(linkId);
        if (link.reclaimed) revert LinkAlreadyReclaimed(linkId);
        if (block.timestamp > link.expiresAt) revert LinkExpired(linkId);
        if (block.timestamp > deadline) revert SignatureExpired(deadline);

        if (keccak256(abi.encode(secret, recipient)) != link.secretHash) revert InvalidSecret();

        uint256 nonce = claimNonces[recipient];
        bytes32 digest = claimDigest(linkId, recipient, secret, nonce, deadline);

        // OpenZeppelin ECDSA.tryRecover enforces low-s malleability protection and rejects address(0).
        (address signer, ECDSA.RecoverError err, ) = ECDSA.tryRecover(digest, signature);
        if (err != ECDSA.RecoverError.NoError || signer != recipient) revert InvalidSignature();

        // Effects before external token transfer.
        link.claimed = true;
        link.claimedBy = recipient;
        claimNonces[recipient] = nonce + 1;

        FHE.allowTransient(link.amount, address(token));
        euint64 transferred = token.confidentialTransfer(recipient, link.amount);

        receiptId = _recordReceipt(link.sender, recipient, transferred, bytes32(0));
        emit ClaimLinkClaimed(linkId, recipient, msg.sender, receiptId);
    }
}
