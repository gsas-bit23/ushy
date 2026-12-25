// Auto-exported from compiled Hardhat artifacts (PocketRouter & BalanceProofDesk)
// plus minimal standard ERC-20, ERC-7984 Wrapper, and Zama ACL ABIs.

export const POCKET_ROUTER_ABI = [
  {
    "inputs": [
      {
        "internalType": "contract IERC7984",
        "name": "token_",
        "type": "address"
      }
    ],
    "stateMutability": "nonpayable",
    "type": "constructor"
  },
  {
    "inputs": [],
    "name": "DuplicateRecipient",
    "type": "error"
  },
  {
    "inputs": [],
    "name": "InvalidSecret",
    "type": "error"
  },
  {
    "inputs": [],
    "name": "InvalidSecretHash",
    "type": "error"
  },
  {
    "inputs": [],
    "name": "InvalidShortString",
    "type": "error"
  },
  {
    "inputs": [],
    "name": "InvalidSignature",
    "type": "error"
  },
  {
    "inputs": [],
    "name": "InvalidTtl",
    "type": "error"
  },
  {
    "inputs": [
      {
        "internalType": "uint256",
        "name": "linkId",
        "type": "uint256"
      }
    ],
    "name": "LinkAlreadyClaimed",
    "type": "error"
  },
  {
    "inputs": [
      {
        "internalType": "uint256",
        "name": "linkId",
        "type": "uint256"
      }
    ],
    "name": "LinkAlreadyReclaimed",
    "type": "error"
  },
  {
    "inputs": [
      {
        "internalType": "uint256",
        "name": "linkId",
        "type": "uint256"
      }
    ],
    "name": "LinkExpired",
    "type": "error"
  },
  {
    "inputs": [
      {
        "internalType": "uint256",
        "name": "linkId",
        "type": "uint256"
      }
    ],
    "name": "LinkNotExpired",
    "type": "error"
  },
  {
    "inputs": [],
    "name": "NotLinkSender",
    "type": "error"
  },
  {
    "inputs": [],
    "name": "ReentrancyGuardReentrantCall",
    "type": "error"
  },
  {
    "inputs": [],
    "name": "SelfTransfer",
    "type": "error"
  },
  {
    "inputs": [
      {
        "internalType": "bytes32",
        "name": "handle",
        "type": "bytes32"
      },
      {
        "internalType": "address",
        "name": "sender",
        "type": "address"
      }
    ],
    "name": "SenderNotAllowedToUseHandle",
    "type": "error"
  },
  {
    "inputs": [
      {
        "internalType": "uint64",
        "name": "deadline",
        "type": "uint64"
      }
    ],
    "name": "SignatureExpired",
    "type": "error"
  },
  {
    "inputs": [
      {
        "internalType": "string",
        "name": "str",
        "type": "string"
      }
    ],
    "name": "StringTooLong",
    "type": "error"
  },
  {
    "inputs": [
      {
        "internalType": "uint256",
        "name": "linkId",
        "type": "uint256"
      }
    ],
    "name": "UnknownLink",
    "type": "error"
  },
  {
    "inputs": [
      {
        "internalType": "uint256",
        "name": "receiptId",
        "type": "uint256"
      }
    ],
    "name": "UnknownReceipt",
    "type": "error"
  },
  {
    "inputs": [],
    "name": "ZamaProtocolUnsupported",
    "type": "error"
  },
  {
    "inputs": [],
    "name": "ZeroAddress",
    "type": "error"
  },
  {
    "anonymous": false,
    "inputs": [
      {
        "indexed": true,
        "internalType": "uint256",
        "name": "linkId",
        "type": "uint256"
      },
      {
        "indexed": true,
        "internalType": "address",
        "name": "recipient",
        "type": "address"
      },
      {
        "indexed": true,
        "internalType": "address",
        "name": "relayer",
        "type": "address"
      },
      {
        "indexed": false,
        "internalType": "uint256",
        "name": "receiptId",
        "type": "uint256"
      }
    ],
    "name": "ClaimLinkClaimed",
    "type": "event"
  },
  {
    "anonymous": false,
    "inputs": [
      {
        "indexed": true,
        "internalType": "uint256",
        "name": "linkId",
        "type": "uint256"
      },
      {
        "indexed": true,
        "internalType": "address",
        "name": "sender",
        "type": "address"
      },
      {
        "indexed": false,
        "internalType": "uint64",
        "name": "expiresAt",
        "type": "uint64"
      }
    ],
    "name": "ClaimLinkCreated",
    "type": "event"
  },
  {
    "anonymous": false,
    "inputs": [
      {
        "indexed": true,
        "internalType": "uint256",
        "name": "linkId",
        "type": "uint256"
      },
      {
        "indexed": true,
        "internalType": "address",
        "name": "sender",
        "type": "address"
      }
    ],
    "name": "ClaimLinkReclaimed",
    "type": "event"
  },
  {
    "anonymous": false,
    "inputs": [
      {
        "indexed": true,
        "internalType": "address",
        "name": "from",
        "type": "address"
      },
      {
        "indexed": false,
        "internalType": "uint256[3]",
        "name": "receiptIds",
        "type": "uint256[3]"
      }
    ],
    "name": "DecoyBatchSent",
    "type": "event"
  },
  {
    "anonymous": false,
    "inputs": [],
    "name": "EIP712DomainChanged",
    "type": "event"
  },
  {
    "anonymous": false,
    "inputs": [
      {
        "indexed": true,
        "internalType": "uint256",
        "name": "openLinkId",
        "type": "uint256"
      },
      {
        "indexed": true,
        "internalType": "address",
        "name": "recipient",
        "type": "address"
      },
      {
        "indexed": true,
        "internalType": "address",
        "name": "relayer",
        "type": "address"
      },
      {
        "indexed": false,
        "internalType": "uint256",
        "name": "receiptId",
        "type": "uint256"
      }
    ],
    "name": "OpenClaimLinkClaimed",
    "type": "event"
  },
  {
    "anonymous": false,
    "inputs": [
      {
        "indexed": true,
        "internalType": "uint256",
        "name": "openLinkId",
        "type": "uint256"
      },
      {
        "indexed": true,
        "internalType": "address",
        "name": "sender",
        "type": "address"
      },
      {
        "indexed": true,
        "internalType": "address",
        "name": "claimSigner",
        "type": "address"
      },
      {
        "indexed": false,
        "internalType": "uint64",
        "name": "expiresAt",
        "type": "uint64"
      }
    ],
    "name": "OpenClaimLinkCreated",
    "type": "event"
  },
  {
    "anonymous": false,
    "inputs": [
      {
        "indexed": true,
        "internalType": "uint256",
        "name": "openLinkId",
        "type": "uint256"
      },
      {
        "indexed": true,
        "internalType": "address",
        "name": "sender",
        "type": "address"
      }
    ],
    "name": "OpenClaimLinkReclaimed",
    "type": "event"
  },
  {
    "anonymous": false,
    "inputs": [
      {
        "indexed": true,
        "internalType": "uint256",
        "name": "receiptId",
        "type": "uint256"
      },
      {
        "indexed": true,
        "internalType": "address",
        "name": "from",
        "type": "address"
      },
      {
        "indexed": true,
        "internalType": "address",
        "name": "to",
        "type": "address"
      },
      {
        "indexed": false,
        "internalType": "bytes32",
        "name": "memoHash",
        "type": "bytes32"
      }
    ],
    "name": "PrivateSent",
    "type": "event"
  },
  {
    "inputs": [],
    "name": "CLAIM_TYPEHASH",
    "outputs": [
      {
        "internalType": "bytes32",
        "name": "",
        "type": "bytes32"
      }
    ],
    "stateMutability": "view",
    "type": "function"
  },
  {
    "inputs": [],
    "name": "MAX_LINK_TTL",
    "outputs": [
      {
        "internalType": "uint64",
        "name": "",
        "type": "uint64"
      }
    ],
    "stateMutability": "view",
    "type": "function"
  },
  {
    "inputs": [],
    "name": "OPEN_CLAIM_TYPEHASH",
    "outputs": [
      {
        "internalType": "bytes32",
        "name": "",
        "type": "bytes32"
      }
    ],
    "stateMutability": "view",
    "type": "function"
  },
  {
    "inputs": [
      {
        "internalType": "uint256",
        "name": "linkId",
        "type": "uint256"
      },
      {
        "internalType": "bytes32",
        "name": "secret",
        "type": "bytes32"
      },
      {
        "internalType": "uint64",
        "name": "deadline",
        "type": "uint64"
      },
      {
        "internalType": "bytes",
        "name": "signature",
        "type": "bytes"
      }
    ],
    "name": "claim",
    "outputs": [
      {
        "internalType": "uint256",
        "name": "receiptId",
        "type": "uint256"
      }
    ],
    "stateMutability": "nonpayable",
    "type": "function"
  },
  {
    "inputs": [
      {
        "internalType": "uint256",
        "name": "linkId",
        "type": "uint256"
      },
      {
        "internalType": "address",
        "name": "recipient",
        "type": "address"
      },
      {
        "internalType": "bytes32",
        "name": "secret",
        "type": "bytes32"
      },
      {
        "internalType": "uint256",
        "name": "nonce",
        "type": "uint256"
      },
      {
        "internalType": "uint64",
        "name": "deadline",
        "type": "uint64"
      }
    ],
    "name": "claimDigest",
    "outputs": [
      {
        "internalType": "bytes32",
        "name": "",
        "type": "bytes32"
      }
    ],
    "stateMutability": "view",
    "type": "function"
  },
  {
    "inputs": [
      {
        "internalType": "uint256",
        "name": "linkId",
        "type": "uint256"
      },
      {
        "internalType": "bytes32",
        "name": "secret",
        "type": "bytes32"
      },
      {
        "internalType": "address",
        "name": "recipient",
        "type": "address"
      },
      {
        "internalType": "uint64",
        "name": "deadline",
        "type": "uint64"
      },
      {
        "internalType": "bytes",
        "name": "signature",
        "type": "bytes"
      }
    ],
    "name": "claimFor",
    "outputs": [
      {
        "internalType": "uint256",
        "name": "receiptId",
        "type": "uint256"
      }
    ],
    "stateMutability": "nonpayable",
    "type": "function"
  },
  {
    "inputs": [
      {
        "internalType": "address",
        "name": "recipient",
        "type": "address"
      }
    ],
    "name": "claimNonces",
    "outputs": [
      {
        "internalType": "uint256",
        "name": "",
        "type": "uint256"
      }
    ],
    "stateMutability": "view",
    "type": "function"
  },
  {
    "inputs": [
      {
        "internalType": "uint256",
        "name": "openLinkId",
        "type": "uint256"
      },
      {
        "internalType": "address",
        "name": "recipient",
        "type": "address"
      },
      {
        "internalType": "uint64",
        "name": "deadline",
        "type": "uint64"
      },
      {
        "internalType": "bytes",
        "name": "signature",
        "type": "bytes"
      }
    ],
    "name": "claimOpenLink",
    "outputs": [
      {
        "internalType": "uint256",
        "name": "receiptId",
        "type": "uint256"
      }
    ],
    "stateMutability": "nonpayable",
    "type": "function"
  },
  {
    "inputs": [
      {
        "internalType": "bytes32",
        "name": "secret",
        "type": "bytes32"
      },
      {
        "internalType": "address",
        "name": "recipient",
        "type": "address"
      }
    ],
    "name": "computeSecretHash",
    "outputs": [
      {
        "internalType": "bytes32",
        "name": "",
        "type": "bytes32"
      }
    ],
    "stateMutability": "pure",
    "type": "function"
  },
  {
    "inputs": [],
    "name": "confidentialProtocolId",
    "outputs": [
      {
        "internalType": "uint256",
        "name": "",
        "type": "uint256"
      }
    ],
    "stateMutability": "view",
    "type": "function"
  },
  {
    "inputs": [
      {
        "internalType": "bytes32",
        "name": "secretHash",
        "type": "bytes32"
      },
      {
        "internalType": "externalEuint64",
        "name": "encAmount",
        "type": "bytes32"
      },
      {
        "internalType": "bytes",
        "name": "inputProof",
        "type": "bytes"
      },
      {
        "internalType": "uint64",
        "name": "ttl",
        "type": "uint64"
      }
    ],
    "name": "createClaimLink",
    "outputs": [
      {
        "internalType": "uint256",
        "name": "linkId",
        "type": "uint256"
      }
    ],
    "stateMutability": "nonpayable",
    "type": "function"
  },
  {
    "inputs": [
      {
        "internalType": "address",
        "name": "claimSigner",
        "type": "address"
      },
      {
        "internalType": "externalEuint64",
        "name": "encryptedAmount",
        "type": "bytes32"
      },
      {
        "internalType": "bytes",
        "name": "inputProof",
        "type": "bytes"
      },
      {
        "internalType": "uint64",
        "name": "expiresAt",
        "type": "uint64"
      }
    ],
    "name": "createOpenClaimLink",
    "outputs": [
      {
        "internalType": "uint256",
        "name": "openLinkId",
        "type": "uint256"
      }
    ],
    "stateMutability": "nonpayable",
    "type": "function"
  },
  {
    "inputs": [],
    "name": "domainSeparator",
    "outputs": [
      {
        "internalType": "bytes32",
        "name": "",
        "type": "bytes32"
      }
    ],
    "stateMutability": "view",
    "type": "function"
  },
  {
    "inputs": [],
    "name": "eip712Domain",
    "outputs": [
      {
        "internalType": "bytes1",
        "name": "fields",
        "type": "bytes1"
      },
      {
        "internalType": "string",
        "name": "name",
        "type": "string"
      },
      {
        "internalType": "string",
        "name": "version",
        "type": "string"
      },
      {
        "internalType": "uint256",
        "name": "chainId",
        "type": "uint256"
      },
      {
        "internalType": "address",
        "name": "verifyingContract",
        "type": "address"
      },
      {
        "internalType": "bytes32",
        "name": "salt",
        "type": "bytes32"
      },
      {
        "internalType": "uint256[]",
        "name": "extensions",
        "type": "uint256[]"
      }
    ],
    "stateMutability": "view",
    "type": "function"
  },
  {
    "inputs": [
      {
        "internalType": "uint256",
        "name": "openLinkId",
        "type": "uint256"
      }
    ],
    "name": "getOpenClaimLink",
    "outputs": [
      {
        "internalType": "address",
        "name": "sender",
        "type": "address"
      },
      {
        "internalType": "address",
        "name": "claimSigner",
        "type": "address"
      },
      {
        "internalType": "uint64",
        "name": "expiresAt",
        "type": "uint64"
      },
      {
        "internalType": "bool",
        "name": "claimed",
        "type": "bool"
      },
      {
        "internalType": "bool",
        "name": "reclaimed",
        "type": "bool"
      }
    ],
    "stateMutability": "view",
    "type": "function"
  },
  {
    "inputs": [],
    "name": "linkCount",
    "outputs": [
      {
        "internalType": "uint256",
        "name": "",
        "type": "uint256"
      }
    ],
    "stateMutability": "view",
    "type": "function"
  },
  {
    "inputs": [
      {
        "internalType": "uint256",
        "name": "linkId",
        "type": "uint256"
      }
    ],
    "name": "linkOf",
    "outputs": [
      {
        "components": [
          {
            "internalType": "address",
            "name": "sender",
            "type": "address"
          },
          {
            "internalType": "bytes32",
            "name": "secretHash",
            "type": "bytes32"
          },
          {
            "internalType": "euint64",
            "name": "amount",
            "type": "bytes32"
          },
          {
            "internalType": "uint64",
            "name": "createdAt",
            "type": "uint64"
          },
          {
            "internalType": "uint64",
            "name": "expiresAt",
            "type": "uint64"
          },
          {
            "internalType": "bool",
            "name": "claimed",
            "type": "bool"
          },
          {
            "internalType": "bool",
            "name": "reclaimed",
            "type": "bool"
          },
          {
            "internalType": "address",
            "name": "claimedBy",
            "type": "address"
          }
        ],
        "internalType": "struct PocketRouter.ClaimLink",
        "name": "",
        "type": "tuple"
      }
    ],
    "stateMutability": "view",
    "type": "function"
  },
  {
    "inputs": [],
    "name": "nextOpenLinkId",
    "outputs": [
      {
        "internalType": "uint256",
        "name": "",
        "type": "uint256"
      }
    ],
    "stateMutability": "view",
    "type": "function"
  },
  {
    "inputs": [
      {
        "internalType": "uint256",
        "name": "openLinkId",
        "type": "uint256"
      },
      {
        "internalType": "address",
        "name": "recipient",
        "type": "address"
      },
      {
        "internalType": "uint64",
        "name": "deadline",
        "type": "uint64"
      }
    ],
    "name": "openClaimDigest",
    "outputs": [
      {
        "internalType": "bytes32",
        "name": "",
        "type": "bytes32"
      }
    ],
    "stateMutability": "view",
    "type": "function"
  },
  {
    "inputs": [],
    "name": "receiptCount",
    "outputs": [
      {
        "internalType": "uint256",
        "name": "",
        "type": "uint256"
      }
    ],
    "stateMutability": "view",
    "type": "function"
  },
  {
    "inputs": [
      {
        "internalType": "address",
        "name": "account",
        "type": "address"
      }
    ],
    "name": "receiptCountOf",
    "outputs": [
      {
        "internalType": "uint256",
        "name": "",
        "type": "uint256"
      }
    ],
    "stateMutability": "view",
    "type": "function"
  },
  {
    "inputs": [
      {
        "internalType": "address",
        "name": "account",
        "type": "address"
      },
      {
        "internalType": "uint256",
        "name": "skip",
        "type": "uint256"
      },
      {
        "internalType": "uint256",
        "name": "count",
        "type": "uint256"
      }
    ],
    "name": "receiptIdsOf",
    "outputs": [
      {
        "internalType": "uint256[]",
        "name": "out",
        "type": "uint256[]"
      }
    ],
    "stateMutability": "view",
    "type": "function"
  },
  {
    "inputs": [
      {
        "internalType": "uint256",
        "name": "receiptId",
        "type": "uint256"
      }
    ],
    "name": "receiptOf",
    "outputs": [
      {
        "components": [
          {
            "internalType": "address",
            "name": "from",
            "type": "address"
          },
          {
            "internalType": "address",
            "name": "to",
            "type": "address"
          },
          {
            "internalType": "euint64",
            "name": "amount",
            "type": "bytes32"
          },
          {
            "internalType": "uint64",
            "name": "timestamp",
            "type": "uint64"
          },
          {
            "internalType": "bytes32",
            "name": "memoHash",
            "type": "bytes32"
          }
        ],
        "internalType": "struct PocketRouter.Receipt",
        "name": "",
        "type": "tuple"
      }
    ],
    "stateMutability": "view",
    "type": "function"
  },
  {
    "inputs": [
      {
        "internalType": "uint256",
        "name": "linkId",
        "type": "uint256"
      }
    ],
    "name": "reclaimExpired",
    "outputs": [],
    "stateMutability": "nonpayable",
    "type": "function"
  },
  {
    "inputs": [
      {
        "internalType": "uint256",
        "name": "openLinkId",
        "type": "uint256"
      }
    ],
    "name": "reclaimExpiredOpenLink",
    "outputs": [],
    "stateMutability": "nonpayable",
    "type": "function"
  },
  {
    "inputs": [
      {
        "internalType": "address",
        "name": "to",
        "type": "address"
      },
      {
        "internalType": "externalEuint64",
        "name": "encAmount",
        "type": "bytes32"
      },
      {
        "internalType": "bytes",
        "name": "inputProof",
        "type": "bytes"
      },
      {
        "internalType": "bytes32",
        "name": "memoHash",
        "type": "bytes32"
      }
    ],
    "name": "sendPrivate",
    "outputs": [
      {
        "internalType": "uint256",
        "name": "receiptId",
        "type": "uint256"
      }
    ],
    "stateMutability": "nonpayable",
    "type": "function"
  },
  {
    "inputs": [
      {
        "internalType": "address[3]",
        "name": "recipients",
        "type": "address[3]"
      },
      {
        "internalType": "externalEuint64[3]",
        "name": "encAmounts",
        "type": "bytes32[3]"
      },
      {
        "internalType": "bytes",
        "name": "inputProof",
        "type": "bytes"
      }
    ],
    "name": "sendWithDecoys",
    "outputs": [
      {
        "internalType": "uint256[3]",
        "name": "receiptIds",
        "type": "uint256[3]"
      }
    ],
    "stateMutability": "nonpayable",
    "type": "function"
  },
  {
    "inputs": [],
    "name": "token",
    "outputs": [
      {
        "internalType": "contract IERC7984",
        "name": "",
        "type": "address"
      }
    ],
    "stateMutability": "view",
    "type": "function"
  }
] as const;

export const BALANCE_PROOF_DESK_ABI = [
  {
    "inputs": [
      {
        "internalType": "contract IERC7984",
        "name": "token_",
        "type": "address"
      }
    ],
    "stateMutability": "nonpayable",
    "type": "constructor"
  },
  {
    "inputs": [
      {
        "internalType": "uint8",
        "name": "rung",
        "type": "uint8"
      }
    ],
    "name": "BadRung",
    "type": "error"
  },
  {
    "inputs": [
      {
        "internalType": "bytes32",
        "name": "balanceHandle",
        "type": "bytes32"
      }
    ],
    "name": "NotGranted",
    "type": "error"
  },
  {
    "inputs": [],
    "name": "ReentrancyGuardReentrantCall",
    "type": "error"
  },
  {
    "inputs": [],
    "name": "SelfVerification",
    "type": "error"
  },
  {
    "inputs": [
      {
        "internalType": "address",
        "name": "subject",
        "type": "address"
      },
      {
        "internalType": "uint64",
        "name": "availableAt",
        "type": "uint64"
      }
    ],
    "name": "SubjectRateLimit",
    "type": "error"
  },
  {
    "inputs": [
      {
        "internalType": "uint256",
        "name": "proofId",
        "type": "uint256"
      }
    ],
    "name": "UnknownProof",
    "type": "error"
  },
  {
    "inputs": [
      {
        "internalType": "address",
        "name": "subject",
        "type": "address"
      },
      {
        "internalType": "address",
        "name": "verifier",
        "type": "address"
      },
      {
        "internalType": "uint64",
        "name": "availableAt",
        "type": "uint64"
      }
    ],
    "name": "VerifierCooldown",
    "type": "error"
  },
  {
    "inputs": [],
    "name": "ZamaProtocolUnsupported",
    "type": "error"
  },
  {
    "inputs": [],
    "name": "ZeroAddress",
    "type": "error"
  },
  {
    "anonymous": false,
    "inputs": [
      {
        "indexed": true,
        "internalType": "uint256",
        "name": "proofId",
        "type": "uint256"
      },
      {
        "indexed": true,
        "internalType": "address",
        "name": "subject",
        "type": "address"
      },
      {
        "indexed": true,
        "internalType": "address",
        "name": "verifier",
        "type": "address"
      },
      {
        "indexed": false,
        "internalType": "uint8",
        "name": "rung",
        "type": "uint8"
      }
    ],
    "name": "BalanceProven",
    "type": "event"
  },
  {
    "inputs": [],
    "name": "COOLDOWN",
    "outputs": [
      {
        "internalType": "uint64",
        "name": "",
        "type": "uint64"
      }
    ],
    "stateMutability": "view",
    "type": "function"
  },
  {
    "inputs": [],
    "name": "MAX_PROOFS_PER_WINDOW",
    "outputs": [
      {
        "internalType": "uint16",
        "name": "",
        "type": "uint16"
      }
    ],
    "stateMutability": "view",
    "type": "function"
  },
  {
    "inputs": [],
    "name": "RUNGS",
    "outputs": [
      {
        "internalType": "uint8",
        "name": "",
        "type": "uint8"
      }
    ],
    "stateMutability": "view",
    "type": "function"
  },
  {
    "inputs": [],
    "name": "confidentialProtocolId",
    "outputs": [
      {
        "internalType": "uint256",
        "name": "",
        "type": "uint256"
      }
    ],
    "stateMutability": "view",
    "type": "function"
  },
  {
    "inputs": [
      {
        "internalType": "address",
        "name": "subject",
        "type": "address"
      }
    ],
    "name": "currentBalanceHandle",
    "outputs": [
      {
        "internalType": "bytes32",
        "name": "",
        "type": "bytes32"
      }
    ],
    "stateMutability": "view",
    "type": "function"
  },
  {
    "inputs": [
      {
        "internalType": "address",
        "name": "subject",
        "type": "address"
      }
    ],
    "name": "isBalanceGranted",
    "outputs": [
      {
        "internalType": "bool",
        "name": "",
        "type": "bool"
      }
    ],
    "stateMutability": "view",
    "type": "function"
  },
  {
    "inputs": [
      {
        "internalType": "uint8",
        "name": "rung",
        "type": "uint8"
      }
    ],
    "name": "ladder",
    "outputs": [
      {
        "internalType": "uint64",
        "name": "",
        "type": "uint64"
      }
    ],
    "stateMutability": "pure",
    "type": "function"
  },
  {
    "inputs": [],
    "name": "proofCount",
    "outputs": [
      {
        "internalType": "uint256",
        "name": "",
        "type": "uint256"
      }
    ],
    "stateMutability": "view",
    "type": "function"
  },
  {
    "inputs": [
      {
        "internalType": "address",
        "name": "subject",
        "type": "address"
      }
    ],
    "name": "proofCountOfSubject",
    "outputs": [
      {
        "internalType": "uint256",
        "name": "",
        "type": "uint256"
      }
    ],
    "stateMutability": "view",
    "type": "function"
  },
  {
    "inputs": [
      {
        "internalType": "address",
        "name": "verifier",
        "type": "address"
      }
    ],
    "name": "proofCountOfVerifier",
    "outputs": [
      {
        "internalType": "uint256",
        "name": "",
        "type": "uint256"
      }
    ],
    "stateMutability": "view",
    "type": "function"
  },
  {
    "inputs": [
      {
        "internalType": "address",
        "name": "subject",
        "type": "address"
      },
      {
        "internalType": "uint256",
        "name": "skip",
        "type": "uint256"
      },
      {
        "internalType": "uint256",
        "name": "count",
        "type": "uint256"
      }
    ],
    "name": "proofIdsOfSubject",
    "outputs": [
      {
        "internalType": "uint256[]",
        "name": "",
        "type": "uint256[]"
      }
    ],
    "stateMutability": "view",
    "type": "function"
  },
  {
    "inputs": [
      {
        "internalType": "address",
        "name": "verifier",
        "type": "address"
      },
      {
        "internalType": "uint256",
        "name": "skip",
        "type": "uint256"
      },
      {
        "internalType": "uint256",
        "name": "count",
        "type": "uint256"
      }
    ],
    "name": "proofIdsOfVerifier",
    "outputs": [
      {
        "internalType": "uint256[]",
        "name": "",
        "type": "uint256[]"
      }
    ],
    "stateMutability": "view",
    "type": "function"
  },
  {
    "inputs": [
      {
        "internalType": "uint256",
        "name": "proofId",
        "type": "uint256"
      }
    ],
    "name": "proofOf",
    "outputs": [
      {
        "components": [
          {
            "internalType": "address",
            "name": "subject",
            "type": "address"
          },
          {
            "internalType": "address",
            "name": "verifier",
            "type": "address"
          },
          {
            "internalType": "uint8",
            "name": "rung",
            "type": "uint8"
          },
          {
            "internalType": "uint64",
            "name": "provenAt",
            "type": "uint64"
          },
          {
            "internalType": "ebool",
            "name": "answer",
            "type": "bytes32"
          }
        ],
        "internalType": "struct BalanceProofDesk.BalanceProof",
        "name": "",
        "type": "tuple"
      }
    ],
    "stateMutability": "view",
    "type": "function"
  },
  {
    "inputs": [
      {
        "internalType": "address",
        "name": "verifier",
        "type": "address"
      },
      {
        "internalType": "uint8",
        "name": "rung",
        "type": "uint8"
      }
    ],
    "name": "proveBalance",
    "outputs": [
      {
        "internalType": "uint256",
        "name": "proofId",
        "type": "uint256"
      },
      {
        "internalType": "ebool",
        "name": "answer",
        "type": "bytes32"
      }
    ],
    "stateMutability": "nonpayable",
    "type": "function"
  },
  {
    "inputs": [
      {
        "internalType": "address",
        "name": "subject",
        "type": "address"
      }
    ],
    "name": "recentProofCount",
    "outputs": [
      {
        "internalType": "uint16",
        "name": "count",
        "type": "uint16"
      }
    ],
    "stateMutability": "view",
    "type": "function"
  },
  {
    "inputs": [
      {
        "internalType": "address",
        "name": "subject",
        "type": "address"
      }
    ],
    "name": "subjectAvailableAt",
    "outputs": [
      {
        "internalType": "uint64",
        "name": "",
        "type": "uint64"
      }
    ],
    "stateMutability": "view",
    "type": "function"
  },
  {
    "inputs": [],
    "name": "token",
    "outputs": [
      {
        "internalType": "contract IERC7984",
        "name": "",
        "type": "address"
      }
    ],
    "stateMutability": "view",
    "type": "function"
  },
  {
    "inputs": [
      {
        "internalType": "address",
        "name": "subject",
        "type": "address"
      },
      {
        "internalType": "address",
        "name": "verifier",
        "type": "address"
      }
    ],
    "name": "verifierAvailableAt",
    "outputs": [
      {
        "internalType": "uint64",
        "name": "",
        "type": "uint64"
      }
    ],
    "stateMutability": "view",
    "type": "function"
  }
] as const;

export const ERC20_ABI = [
  {
    type: "function",
    name: "balanceOf",
    stateMutability: "view",
    inputs: [{ name: "account", type: "address" }],
    outputs: [{ name: "", type: "uint256" }],
  },
  {
    type: "function",
    name: "decimals",
    stateMutability: "view",
    inputs: [],
    outputs: [{ name: "", type: "uint8" }],
  },
  {
    type: "function",
    name: "symbol",
    stateMutability: "view",
    inputs: [],
    outputs: [{ name: "", type: "string" }],
  },
  {
    type: "function",
    name: "allowance",
    stateMutability: "view",
    inputs: [
      { name: "owner", type: "address" },
      { name: "spender", type: "address" },
    ],
    outputs: [{ name: "", type: "uint256" }],
  },
  {
    type: "function",
    name: "approve",
    stateMutability: "nonpayable",
    inputs: [
      { name: "spender", type: "address" },
      { name: "amount", type: "uint256" },
    ],
    outputs: [{ name: "", type: "bool" }],
  },
  {
    type: "event",
    name: "Transfer",
    anonymous: false,
    inputs: [
      { name: "from", type: "address", indexed: true },
      { name: "to", type: "address", indexed: true },
      { name: "value", type: "uint256", indexed: false },
    ],
  },
] as const;

export const CUSDC_ABI = [
  {
    type: "function",
    name: "confidentialBalanceOf",
    stateMutability: "view",
    inputs: [{ name: "account", type: "address" }],
    outputs: [{ name: "", type: "bytes32" }],
  },
  {
    type: "function",
    name: "isOperator",
    stateMutability: "view",
    inputs: [
      { name: "holder", type: "address" },
      { name: "spender", type: "address" },
    ],
    outputs: [{ name: "", type: "bool" }],
  },
  {
    type: "function",
    name: "setOperator",
    stateMutability: "nonpayable",
    inputs: [
      { name: "operator", type: "address" },
      { name: "until", type: "uint48" },
    ],
    outputs: [],
  },
  {
    type: "function",
    name: "decimals",
    stateMutability: "view",
    inputs: [],
    outputs: [{ name: "", type: "uint8" }],
  },
] as const;

export const ZAMA_ACL_ABI = [
  {
    type: "function",
    name: "allow",
    stateMutability: "nonpayable",
    inputs: [
      { name: "handle", type: "bytes32" },
      { name: "account", type: "address" },
    ],
    outputs: [],
  },
  {
    type: "function",
    name: "persistAllowed",
    stateMutability: "view",
    inputs: [
      { name: "handle", type: "bytes32" },
      { name: "account", type: "address" },
    ],
    outputs: [{ name: "", type: "bool" }],
  },
  {
    type: "function",
    name: "delegateForUserDecryption",
    stateMutability: "nonpayable",
    inputs: [
      { name: "delegate", type: "address" },
      { name: "contractAddress", type: "address" },
      { name: "expirationDate", type: "uint64" },
    ],
    outputs: [],
  },
  {
    type: "function",
    name: "revokeDelegationForUserDecryption",
    stateMutability: "nonpayable",
    inputs: [
      { name: "delegate", type: "address" },
      { name: "contractAddress", type: "address" },
    ],
    outputs: [],
  },
  {
    type: "function",
    name: "getUserDecryptionDelegationExpirationDate",
    stateMutability: "view",
    inputs: [
      { name: "delegator", type: "address" },
      { name: "delegate", type: "address" },
      { name: "contractAddress", type: "address" },
    ],
    outputs: [{ name: "", type: "uint64" }],
  },
] as const;

export const FIXED_EXIT_BATCHER_ABI = [
  {
    type: "error",
    name: "AccountingMismatch",
    inputs: [
      { name: "expectedTotal", type: "uint256" },
      { name: "cleartextTotal", type: "uint256" },
    ],
  },
  {
    type: "error",
    name: "AlreadyReclaimed",
    inputs: [
      { name: "bucketId", type: "uint8" },
      { name: "batchId", type: "uint256" },
      { name: "account", type: "address" },
    ],
  },
  {
    type: "error",
    name: "BatchCanExecute",
    inputs: [
      { name: "bucketId", type: "uint8" },
      { name: "batchId", type: "uint256" },
    ],
  },
  {
    type: "error",
    name: "BatchFull",
    inputs: [
      { name: "bucketId", type: "uint8" },
      { name: "batchId", type: "uint256" },
    ],
  },
  {
    type: "error",
    name: "BatchNotCancelled",
    inputs: [
      { name: "bucketId", type: "uint8" },
      { name: "batchId", type: "uint256" },
    ],
  },
  {
    type: "error",
    name: "BatchNotExecuting",
    inputs: [
      { name: "bucketId", type: "uint8" },
      { name: "batchId", type: "uint256" },
    ],
  },
  {
    type: "error",
    name: "BatchNotOpen",
    inputs: [
      { name: "bucketId", type: "uint8" },
      { name: "batchId", type: "uint256" },
    ],
  },
  {
    type: "error",
    name: "BatchNotReady",
    inputs: [
      { name: "bucketId", type: "uint8" },
      { name: "batchId", type: "uint256" },
    ],
  },
  {
    type: "error",
    name: "DeadlineNotReached",
    inputs: [
      { name: "bucketId", type: "uint8" },
      { name: "batchId", type: "uint256" },
      { name: "deadline", type: "uint64" },
    ],
  },
  {
    type: "error",
    name: "DuplicateJoiner",
    inputs: [
      { name: "bucketId", type: "uint8" },
      { name: "batchId", type: "uint256" },
      { name: "joiner", type: "address" },
    ],
  },
  {
    type: "error",
    name: "InsufficientUnwrappedFunds",
    inputs: [
      { name: "expectedUnderlying", type: "uint256" },
      { name: "actualUnderlying", type: "uint256" },
    ],
  },
  {
    type: "error",
    name: "InvalidBucket",
    inputs: [{ name: "bucketId", type: "uint8" }],
  },
  {
    type: "error",
    name: "InvalidRate",
    inputs: [],
  },
  {
    type: "error",
    name: "InvalidValidityLength",
    inputs: [
      { name: "expected", type: "uint256" },
      { name: "actual", type: "uint256" },
    ],
  },
  {
    type: "error",
    name: "NotInBatch",
    inputs: [
      { name: "bucketId", type: "uint8" },
      { name: "batchId", type: "uint256" },
      { name: "account", type: "address" },
    ],
  },
  {
    type: "error",
    name: "ZeroAddress",
    inputs: [],
  },
  {
    type: "event",
    name: "BatchCancelled",
    anonymous: false,
    inputs: [
      { name: "bucketId", type: "uint8", indexed: true },
      { name: "batchId", type: "uint256", indexed: true },
      { name: "participantCount", type: "uint256", indexed: false },
    ],
  },
  {
    type: "event",
    name: "BatchExecuted",
    anonymous: false,
    inputs: [
      { name: "bucketId", type: "uint8", indexed: true },
      { name: "batchId", type: "uint256", indexed: true },
      { name: "unwrapRequestId", type: "bytes32", indexed: false },
      { name: "participantCount", type: "uint256", indexed: false },
    ],
  },
  {
    type: "event",
    name: "BatchFinalized",
    anonymous: false,
    inputs: [
      { name: "bucketId", type: "uint8", indexed: true },
      { name: "batchId", type: "uint256", indexed: true },
      { name: "validCount", type: "uint256", indexed: false },
      { name: "totalSlots", type: "uint256", indexed: false },
    ],
  },
  {
    type: "event",
    name: "BatchJoined",
    anonymous: false,
    inputs: [
      { name: "bucketId", type: "uint8", indexed: true },
      { name: "batchId", type: "uint256", indexed: true },
      { name: "joiner", type: "address", indexed: true },
      { name: "exitRecipient", type: "address", indexed: false },
      { name: "participantCount", type: "uint256", indexed: false },
      { name: "deadline", type: "uint64", indexed: false },
    ],
  },
  {
    type: "event",
    name: "BatchLeft",
    anonymous: false,
    inputs: [
      { name: "bucketId", type: "uint8", indexed: true },
      { name: "batchId", type: "uint256", indexed: true },
      { name: "joiner", type: "address", indexed: true },
      { name: "participantCount", type: "uint256", indexed: false },
    ],
  },
  {
    type: "event",
    name: "BatchReclaimed",
    anonymous: false,
    inputs: [
      { name: "bucketId", type: "uint8", indexed: true },
      { name: "batchId", type: "uint256", indexed: true },
      { name: "joiner", type: "address", indexed: true },
    ],
  },
  {
    type: "function",
    name: "BUCKET_COUNT",
    stateMutability: "view",
    inputs: [],
    outputs: [{ name: "", type: "uint8" }],
  },
  {
    type: "function",
    name: "BATCH_THRESHOLD",
    stateMutability: "view",
    inputs: [],
    outputs: [{ name: "", type: "uint256" }],
  },
  {
    type: "function",
    name: "MIN_DEADLINE_EXECUTION",
    stateMutability: "view",
    inputs: [],
    outputs: [{ name: "", type: "uint256" }],
  },
  {
    type: "function",
    name: "BATCH_DURATION",
    stateMutability: "view",
    inputs: [],
    outputs: [{ name: "", type: "uint64" }],
  },
  {
    type: "function",
    name: "bucketDenomination",
    stateMutability: "pure",
    inputs: [{ name: "bucketId", type: "uint8" }],
    outputs: [{ name: "", type: "uint64" }],
  },
  {
    type: "function",
    name: "currentBatchId",
    stateMutability: "view",
    inputs: [{ name: "bucketId", type: "uint8" }],
    outputs: [{ name: "", type: "uint256" }],
  },
  {
    type: "function",
    name: "getBatchSummary",
    stateMutability: "view",
    inputs: [
      { name: "bucketId", type: "uint8" },
      { name: "batchId", type: "uint256" },
    ],
    outputs: [
      { name: "state", type: "uint8" },
      { name: "denomination", type: "uint64" },
      { name: "deadline", type: "uint64" },
      { name: "executedAt", type: "uint64" },
      { name: "participantCount", type: "uint256" },
      { name: "unwrapRequestId", type: "bytes32" },
      { name: "finalizedValidCount", type: "uint256" },
    ],
  },
  {
    type: "function",
    name: "getCurrentBatchSummary",
    stateMutability: "view",
    inputs: [{ name: "bucketId", type: "uint8" }],
    outputs: [
      { name: "batchId", type: "uint256" },
      { name: "state", type: "uint8" },
      { name: "denomination", type: "uint64" },
      { name: "deadline", type: "uint64" },
      { name: "participantCount", type: "uint256" },
      { name: "canExecuteNow", type: "bool" },
      { name: "canCancelNow", type: "bool" },
    ],
  },
  {
    type: "function",
    name: "getBatchSlots",
    stateMutability: "view",
    inputs: [
      { name: "bucketId", type: "uint8" },
      { name: "batchId", type: "uint256" },
    ],
    outputs: [
      { name: "joiners", type: "address[]" },
      { name: "exitRecipients", type: "address[]" },
      { name: "validHandles", type: "bytes32[]" },
      { name: "reclaimedFlags", type: "bool[]" },
    ],
  },
  {
    type: "function",
    name: "getSlotFor",
    stateMutability: "view",
    inputs: [
      { name: "bucketId", type: "uint8" },
      { name: "batchId", type: "uint256" },
      { name: "joiner", type: "address" },
    ],
    outputs: [
      { name: "inBatch", type: "bool" },
      { name: "exitRecipient", type: "address" },
      { name: "acceptedHandle", type: "bytes32" },
      { name: "validHandle", type: "bytes32" },
      { name: "reclaimed", type: "bool" },
    ],
  },
  {
    type: "function",
    name: "hasActiveSlot",
    stateMutability: "view",
    inputs: [
      { name: "bucketId", type: "uint8" },
      { name: "batchId", type: "uint256" },
      { name: "joiner", type: "address" },
    ],
    outputs: [{ name: "", type: "bool" }],
  },
  {
    type: "function",
    name: "join",
    stateMutability: "nonpayable",
    inputs: [
      { name: "bucketId", type: "uint8" },
      { name: "exitRecipient", type: "address" },
      { name: "encAmount", type: "bytes32" },
      { name: "inputProof", type: "bytes" },
    ],
    outputs: [{ name: "batchId", type: "uint256" }],
  },
  {
    type: "function",
    name: "leave",
    stateMutability: "nonpayable",
    inputs: [{ name: "bucketId", type: "uint8" }],
    outputs: [{ name: "batchId", type: "uint256" }],
  },
  {
    type: "function",
    name: "execute",
    stateMutability: "nonpayable",
    inputs: [{ name: "bucketId", type: "uint8" }],
    outputs: [
      { name: "batchId", type: "uint256" },
      { name: "unwrapRequestId", type: "bytes32" },
    ],
  },
  {
    type: "function",
    name: "finalize",
    stateMutability: "nonpayable",
    inputs: [
      { name: "bucketId", type: "uint8" },
      { name: "batchId", type: "uint256" },
      { name: "cleartextTotal", type: "uint64" },
      { name: "unwrapDecryptionProof", type: "bytes" },
      { name: "slotValids", type: "bool[]" },
      { name: "validityDecryptionProof", type: "bytes" },
    ],
    outputs: [],
  },
  {
    type: "function",
    name: "cancelExpiredBatch",
    stateMutability: "nonpayable",
    inputs: [{ name: "bucketId", type: "uint8" }],
    outputs: [{ name: "batchId", type: "uint256" }],
  },
  {
    type: "function",
    name: "reclaim",
    stateMutability: "nonpayable",
    inputs: [
      { name: "bucketId", type: "uint8" },
      { name: "batchId", type: "uint256" },
    ],
    outputs: [],
  },
] as const;
