// SPDX-License-Identifier: MIT
pragma solidity 0.8.27;

import {ZamaBscConfig} from "@fhevm/solidity/config/ZamaConfig.sol";
import {IERC20} from "@openzeppelin/contracts/interfaces/IERC20.sol";
import {ERC7984} from "@openzeppelin/confidential-contracts/token/ERC7984/ERC7984.sol";
import {ERC7984ERC20Wrapper} from "@openzeppelin/confidential-contracts/token/ERC7984/extensions/ERC7984ERC20Wrapper.sol";

/// @title MockConfidentialWrapper
/// @notice Local-only ERC-7984 ERC-20 wrapper mirroring BSC Testnet cUSDCMock (6 decimals, 1:1 wrap/unwrap).
/// @dev Used strictly in local Hardhat tests for FixedExitBatcher end-to-end unwrap/finalize testing.
contract MockConfidentialWrapper is ZamaBscConfig, ERC7984ERC20Wrapper {
    constructor(
        IERC20 underlying_,
        string memory name_,
        string memory symbol_
    ) ERC7984(name_, symbol_, "") ERC7984ERC20Wrapper(underlying_) {}
}
