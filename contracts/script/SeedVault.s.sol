// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

import {Script, console} from "forge-std/Script.sol";
import {BrickBox} from "../src/BrickBox.sol";

/// Mints one token per box physically held in the Brickable vault.
/// Today: 2 x Iron Man Mark 3 (76344). Add a box here only once it is physically in the vault.
/// Run with the VAULT key. Env: BOX = BrickBox address, TO = receiver (default: the vault itself).
/// Serials BK-<set>-<n> are the stickers to put on the real boxes.
contract SeedVault is Script {
    function run() external {
        BrickBox box = BrickBox(vm.envAddress("BOX"));
        address to = vm.envOr("TO", msg.sender);
        uint32[1] memory sets = [uint32(76344)];
        uint8[1] memory qty = [2];

        vm.startBroadcast();
        for (uint256 i; i < sets.length; i++) {
            for (uint256 n = 1; n <= qty[i]; n++) {
                bytes32 serial = bytes32(bytes(string.concat("BK-", vm.toString(sets[i]), "-", vm.toString(n))));
                uint256 id = box.mint(to, sets[i], serial, 0);
                console.log("minted", id, sets[i]);
            }
        }
        vm.stopBroadcast();
    }
}
