// SPDX-License-Identifier: MIT
pragma solidity 0.8.27;

import {FHE, externalEuint64} from "@fhevm/solidity/lib/FHE.sol";
import {ZamaBscConfig} from "@fhevm/solidity/config/ZamaConfig.sol";
import {ERC7984} from "@openzeppelin/confidential-contracts/token/ERC7984/ERC7984.sol";

/// @title MockConfidentialToken
/// @notice Local-only ERC-7984 test token built on OpenZeppelin's real ERC7984 implementation.
/// @dev Used in local tests both as the primary confidential USD mock and as a secondary
///      wrong-token instance to test handle isolation in BalanceProofDesk.
contract MockConfidentialToken is ZamaBscConfig, ERC7984 {
    constructor(string memory name_, string memory symbol_) ERC7984(name_, symbol_, "") {}

    function mint(address to, externalEuint64 amount, bytes calldata inputProof) external {
        _mint(to, FHE.fromExternal(amount, inputProof));
    }
}
