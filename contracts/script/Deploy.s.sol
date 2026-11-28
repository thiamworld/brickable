// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

import {Script, console} from "forge-std/Script.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {BrickBox} from "../src/BrickBox.sol";
import {BrickMarket, IBrickBox} from "../src/BrickMarket.sol";
import {MockUSDG} from "../src/MockUSDG.sol";

/// Deploys BrickBox + BrickMarket.
/// Env: ADMIN, VAULT, TREASURY (default: the deployer). USDG = real USDG address.
/// If USDG is unset, a MockUSDG is deployed, which is refused on any chain but local/testnet.
contract Deploy is Script {
    uint256 constant ROBINHOOD_CHAIN = 4663;
    // Official USDG on Robinhood Chain: docs.robinhood.com/chain/contracts
    address constant RH_USDG = 0x5fc5360D0400a0Fd4f2af552ADD042D716F1d168;

    function run() external returns (BrickBox box, BrickMarket market, address usdg) {
        address me = msg.sender;
        address admin = vm.envOr("ADMIN", me);
        address vault = vm.envOr("VAULT", me);
        address treasury = vm.envOr("TREASURY", me);
        usdg = vm.envOr("USDG", address(0));
        bool testnet = vm.envOr("TESTNET", false);

        if (block.chainid == ROBINHOOD_CHAIN) {
            if (usdg == address(0)) usdg = RH_USDG;
            require(usdg == RH_USDG, "wrong USDG for Robinhood Chain");
        }

        vm.startBroadcast();
        if (usdg == address(0)) {
            require(block.chainid == 31337 || testnet, "USDG address required outside local/testnet");
            usdg = address(new MockUSDG());
        }
        box = new BrickBox(
            admin, vault, IERC20(usdg), vm.envOr("BASE_URI", string("https://www.brickable.fun/api/box/"))
        );
        market = new BrickMarket(admin, IERC20(usdg), IBrickBox(address(box)), treasury);
        // The box contract must know the market so it can hold the escrow of Brickable's own sales.
        if (admin == me) box.setMarket(address(market));
        else console.log("TODO as admin: box.setMarket(market)");
        vm.stopBroadcast();

        console.log("USDG       ", usdg);
        console.log("BrickBox   ", address(box));
        console.log("BrickMarket", address(market));
    }
}
