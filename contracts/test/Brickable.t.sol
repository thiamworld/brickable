// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

import {Test} from "forge-std/Test.sol";
import {BrickBox} from "../src/BrickBox.sol";
import {BrickMarket, IBrickBox} from "../src/BrickMarket.sol";
import {MockUSDG} from "../src/MockUSDG.sol";
import {IAccessControl} from "@openzeppelin/contracts/access/IAccessControl.sol";
import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";

contract BrickableTest is Test {
    BrickBox box;
    BrickMarket market;
    MockUSDG usdg;

    address admin = makeAddr("admin");
    address vault = makeAddr("vault");
    address treasury = makeAddr("treasury");
    address alice = makeAddr("alice");
    address bob = makeAddr("bob");
    address eve = makeAddr("eve");

    uint32 constant MARK3 = 76344;

    function setUp() public {
        usdg = new MockUSDG();
        box = new BrickBox(admin, vault, usdg, "https://www.brickable.fun/api/box/");
        market = new BrickMarket(admin, usdg, IBrickBox(address(box)), treasury);
        usdg.mint(bob, 10_000e6);
        vm.prank(bob);
        usdg.approve(address(market), type(uint256).max);
        vm.startPrank(admin);
        box.setRedeemOpen(true);
        box.setMarket(address(market));
        vm.stopPrank();
    }

    // ---------- Escrow and refund of Brickable treasury boxes ----------

    /// Brickable (the vault wallet) mints a real box to itself and lists it.
    function _treasurySale(bytes32 serial, uint96 price) internal returns (uint256 id) {
        vm.startPrank(vault);
        id = box.mint(vault, MARK3, serial, 0);
        box.setApprovalForAll(address(market), true);
        market.list(id, price);
        vm.stopPrank();
    }

    function _closeDeliveries() internal {
        vm.prank(admin);
        box.setRedeemOpen(false);
    }

    function test_treasurySaleIsEscrowedInFullWithNoFee() public {
        _closeDeliveries();
        uint256 id = _treasurySale("BK-T-1", 150e6);
        vm.prank(bob);
        market.buy(id, 150e6);
        assertEq(box.ownerOf(id), bob);
        assertEq(usdg.balanceOf(vault), 0); // Brickable is not paid yet
        assertEq(usdg.balanceOf(treasury), 0); // no fee on an escrowed sale
        assertEq(usdg.balanceOf(address(box)), 150e6);
        assertEq(box.boxOf(id).collateral, 150e6);
        assertEq(box.totalCollateral(), 150e6);
    }

    function test_refundReturnsUsdgAndTokenGoesBackToBrickable() public {
        _closeDeliveries();
        uint256 id = _treasurySale("BK-T-1", 150e6);
        vm.prank(bob);
        market.buy(id, 150e6);
        vm.prank(bob);
        box.refund(id);
        assertEq(usdg.balanceOf(bob), 10_000e6); // all of it back
        assertEq(box.ownerOf(id), vault);
        assertEq(box.boxOf(id).collateral, 0);
        assertEq(box.totalCollateral(), 0);
        assertEq(usdg.balanceOf(address(box)), 0);
        // the old listing is void; Brickable can sell the box again and it is escrowed again
        vm.prank(vault);
        market.list(id, 160e6);
        vm.prank(bob);
        market.buy(id, 160e6);
        assertEq(box.boxOf(id).collateral, 160e6);
    }

    function test_onlyHolderRefundsAndOnlyOnce() public {
        _closeDeliveries();
        uint256 id = _treasurySale("BK-T-1", 150e6);
        vm.prank(bob);
        market.buy(id, 150e6);
        vm.prank(eve);
        vm.expectRevert(abi.encodeWithSelector(BrickBox.NotHolder.selector, id));
        box.refund(id);
        vm.prank(bob);
        box.refund(id);
        vm.prank(vault); // Brickable holds it again, with nothing in escrow
        vm.expectRevert(abi.encodeWithSelector(BrickBox.NothingToRefund.selector, id));
        box.refund(id);
    }

    function test_refundRightFollowsTheTokenOnResale() public {
        _closeDeliveries();
        uint256 id = _treasurySale("BK-T-1", 150e6);
        vm.prank(bob);
        market.buy(id, 150e6);
        // bob resells to alice for more: a normal sale, bob is paid and the fee applies
        usdg.mint(alice, 200e6);
        vm.startPrank(bob);
        box.approve(address(market), id);
        market.list(id, 200e6);
        vm.stopPrank();
        vm.startPrank(alice);
        usdg.approve(address(market), 200e6);
        market.buy(id, 200e6);
        vm.stopPrank();
        assertEq(usdg.balanceOf(bob), 10_000e6 - 150e6 + 196e6);
        assertEq(usdg.balanceOf(treasury), 4e6);
        assertEq(box.boxOf(id).collateral, 150e6); // escrow unchanged
        vm.prank(alice);
        box.refund(id);
        assertEq(usdg.balanceOf(alice), 150e6);
        assertEq(box.ownerOf(id), vault);
    }

    function test_boxWithoutEscrowCannotBeRefunded() public {
        uint256 id = _mintTo(alice, "BK-0001");
        vm.prank(alice);
        vm.expectRevert(abi.encodeWithSelector(BrickBox.NothingToRefund.selector, id));
        box.refund(id);
        uint256 b = _mintBacked(alice, 100e6);
        vm.prank(alice);
        vm.expectRevert(abi.encodeWithSelector(BrickBox.WrongKind.selector, b));
        box.refund(b);
    }

    function test_redeemSendsEscrowToBrickable() public {
        uint256 id = _treasurySale("BK-T-1", 150e6); // deliveries open since setUp
        vm.prank(bob);
        market.buy(id, 150e6);
        assertEq(box.boxOf(id).collateral, 150e6); // still inside the grace period
        vm.prank(bob);
        box.redeem(id, "ship");
        assertEq(usdg.balanceOf(vault), 150e6);
        assertEq(box.totalCollateral(), 0);
        assertEq(usdg.balanceOf(address(box)), 0);
    }

    function test_refundWindowAndReleaseAfterGrace() public {
        _closeDeliveries();
        uint256 id = _treasurySale("BK-T-1", 150e6);
        vm.prank(bob);
        market.buy(id, 150e6);
        uint256[] memory ids = new uint256[](1);
        ids[0] = id;
        vm.prank(vault);
        vm.expectRevert(BrickBox.EscrowNotReleasable.selector);
        box.releaseEscrow(ids); // deliveries closed: Brickable cannot take the escrow
        vm.prank(admin);
        box.setRedeemOpen(true);
        vm.warp(block.timestamp + 7 days - 1);
        vm.prank(vault);
        vm.expectRevert(BrickBox.EscrowNotReleasable.selector);
        box.releaseEscrow(ids); // still inside the grace period
        vm.warp(block.timestamp + 1);
        vm.prank(bob);
        vm.expectRevert(BrickBox.RefundWindowClosed.selector);
        box.refund(id);
        vm.prank(eve);
        vm.expectRevert();
        box.releaseEscrow(ids);
        vm.prank(vault);
        box.releaseEscrow(ids);
        assertEq(usdg.balanceOf(vault), 150e6);
        assertEq(box.boxOf(id).collateral, 0);
        assertEq(box.ownerOf(id), bob); // bob keeps the box token and can still have it shipped
        vm.prank(vault);
        box.releaseEscrow(ids); // nothing left: no effect
        assertEq(usdg.balanceOf(vault), 150e6);
    }

    function test_refundStillOpenDuringGrace() public {
        _closeDeliveries();
        uint256 id = _treasurySale("BK-T-1", 150e6);
        vm.prank(bob);
        market.buy(id, 150e6);
        vm.prank(admin);
        box.setRedeemOpen(true);
        vm.warp(block.timestamp + 6 days);
        vm.prank(bob);
        box.refund(id);
        assertEq(usdg.balanceOf(bob), 10_000e6);
    }

    function test_afterGraceTreasurySalesPayBrickableDirectly() public {
        vm.warp(block.timestamp + 7 days); // deliveries open since setUp
        uint256 id = _treasurySale("BK-T-1", 150e6);
        vm.prank(bob);
        market.buy(id, 150e6);
        assertEq(usdg.balanceOf(vault), 147e6);
        assertEq(usdg.balanceOf(treasury), 3e6);
        assertEq(box.boxOf(id).collateral, 0);
    }

    function test_closingDeliveriesRestartsTheGrace() public {
        vm.warp(block.timestamp + 30 days);
        _closeDeliveries();
        uint256 id = _treasurySale("BK-T-1", 150e6);
        vm.prank(bob);
        market.buy(id, 150e6);
        vm.prank(admin);
        box.setRedeemOpen(true); // reopened: a new 7 day window starts now
        vm.prank(bob);
        box.refund(id);
        assertEq(usdg.balanceOf(bob), 10_000e6);
    }

    function test_onlyMarketRecordsEscrow() public {
        vm.prank(vault);
        uint256 id = box.mint(vault, MARK3, "BK-0001", 0);
        vm.prank(eve);
        vm.expectRevert(BrickBox.NotMarket.selector);
        box.escrow(id, 1e6);
        // even the market cannot record USDG it did not send
        vm.prank(address(market));
        vm.expectRevert(BrickBox.Underfunded.selector);
        box.escrow(id, 1e6);
    }

    function test_adminCannotStripABuyersEscrowByChangingTheMarket() public {
        _closeDeliveries();
        uint256 id = _treasurySale("BK-T-1", 150e6);
        vm.prank(bob);
        market.buy(id, 150e6);
        // the admin points `market` at a wallet it controls and tries to overwrite bob's escrow with 0
        vm.prank(admin);
        box.setMarket(eve);
        vm.prank(eve);
        vm.expectRevert(abi.encodeWithSelector(BrickBox.NotHolder.selector, id));
        box.escrow(id, 0);
        assertEq(box.boxOf(id).collateral, 150e6);
        vm.prank(bob);
        box.refund(id);
        assertEq(usdg.balanceOf(bob), 10_000e6);
    }

    function test_treasurySaleFailsClosedWhenMarketNotLinked() public {
        _closeDeliveries();
        vm.prank(admin);
        box.setMarket(address(0));
        uint256 id = _treasurySale("BK-T-1", 150e6);
        vm.prank(bob);
        vm.expectRevert(BrickBox.NotMarket.selector);
        market.buy(id, 150e6);
        assertEq(usdg.balanceOf(bob), 10_000e6);
        assertEq(box.ownerOf(id), vault);
    }

    function test_escrowNeverMixesWithBackedCollateral() public {
        _closeDeliveries();
        uint256 b = _mintBacked(alice, 592e6);
        uint256 id = _treasurySale("BK-T-1", 150e6);
        vm.prank(bob);
        market.buy(id, 150e6);
        assertEq(box.totalCollateral(), 742e6);
        vm.prank(bob);
        box.refund(id);
        assertEq(usdg.balanceOf(address(box)), 592e6);
        vm.prank(alice);
        box.cashOut(b);
        assertEq(usdg.balanceOf(address(box)), 0);
        assertEq(box.totalCollateral(), 0);
    }

    function test_resaleByBrickableReleasesOldEscrow() public {
        _closeDeliveries();
        uint256 id = _treasurySale("BK-T-1", 150e6);
        vm.prank(bob);
        market.buy(id, 150e6);
        // bob sends the token back to Brickable without refunding: its escrow belongs to Brickable
        vm.prank(bob);
        box.transferFrom(bob, vault, id);
        vm.prank(vault);
        market.list(id, 170e6);
        vm.prank(bob);
        market.buy(id, 170e6);
        assertEq(usdg.balanceOf(vault), 150e6);
        assertEq(box.boxOf(id).collateral, 170e6);
        assertEq(box.totalCollateral(), 170e6);
        assertEq(usdg.balanceOf(address(box)), 170e6);
    }

    function test_treasuryAndMarketSettersAreAdminOnly() public {
        vm.prank(eve);
        vm.expectRevert();
        box.setTreasury(eve);
        vm.prank(eve);
        vm.expectRevert();
        box.setMarket(eve);
        vm.prank(admin);
        vm.expectRevert(BrickBox.ZeroAddress.selector);
        box.setTreasury(address(0));
        vm.prank(admin);
        box.setTreasury(alice);
        assertEq(box.treasury(), alice);
    }

    // ---------- Review fixes ----------

    function test_redeemClosedByDefaultAndAdminOnly() public {
        BrickBox fresh = new BrickBox(admin, vault, usdg, "x");
        assertFalse(fresh.redeemOpen());
        vm.prank(vault);
        uint256 id = fresh.mint(alice, MARK3, "BK-0001", 0);
        vm.prank(alice);
        vm.expectRevert(BrickBox.RedeemClosed.selector);
        fresh.redeem(id, "ship");
        vm.prank(eve);
        vm.expectRevert();
        fresh.setRedeemOpen(true);
        vm.prank(admin);
        fresh.setRedeemOpen(true);
        vm.prank(alice);
        fresh.redeem(id, "ship");
    }

    function test_conversionVoidsListing() public {
        // Brickable lists a Backed item, then converts it: the buyer must not get a different thing.
        uint256 id = _mintBacked(vault, 592e6);
        vm.startPrank(vault);
        box.setApprovalForAll(address(market), true);
        market.list(id, 600e6);
        box.convertToVaulted(id, "BK-76210-1", 0);
        vm.stopPrank();
        (address s,) = market.activeListing(id);
        assertEq(s, address(0));
        vm.prank(bob);
        vm.expectRevert(BrickMarket.NotListed.selector);
        market.buy(id, 600e6);
    }

    function test_revokedApprovalIsNotLive() public {
        uint256 id = _mintTo(alice, "BK-0001");
        _list(id, 150e6);
        vm.prank(alice);
        box.approve(address(0), id);
        (address s,) = market.activeListing(id);
        assertEq(s, address(0));
        vm.prank(bob);
        vm.expectRevert(BrickMarket.NotListed.selector);
        market.buy(id, 150e6);
    }

    function test_reentrantReceiverCannotBreakAccounting() public {
        Reenter r = new Reenter(box, usdg);
        _price(76210, 100e6);
        usdg.mint(address(r), 300e6);
        r.go(); // mints, and cashes out from inside the mint callback
        assertEq(usdg.balanceOf(address(box)), box.totalCollateral());
        assertEq(usdg.balanceOf(address(r)), 300e6 - box.totalCollateral());
    }

    function _mintTo(address to, bytes32 serial) internal returns (uint256) {
        vm.prank(vault);
        return box.mint(to, MARK3, serial, 0);
    }

    function _list(uint256 id, uint96 price) internal {
        vm.startPrank(alice);
        box.approve(address(market), id);
        market.list(id, price);
        vm.stopPrank();
    }

    // ---------- BrickBox ----------

    function test_mintStoresBox() public {
        uint256 id = _mintTo(alice, "BK-0001");
        assertEq(box.ownerOf(id), alice);
        BrickBox.Box memory b = box.boxOf(id);
        assertEq(b.setNumber, MARK3);
        assertEq(b.serial, bytes32("BK-0001"));
        assertEq(box.totalSupply(), 1);
        assertEq(box.tokenURI(id), "https://www.brickable.fun/api/box/1");
    }

    function test_onlyVaultMints() public {
        vm.expectRevert(
            abi.encodeWithSelector(IAccessControl.AccessControlUnauthorizedAccount.selector, eve, box.VAULT_ROLE())
        );
        vm.prank(eve);
        box.mint(eve, MARK3, "FAKE", 0);
    }

    function test_serialCannotBeMintedTwice() public {
        _mintTo(alice, "BK-0001");
        vm.expectRevert(abi.encodeWithSelector(BrickBox.SerialAlreadyUsed.selector, bytes32("BK-0001")));
        _mintTo(bob, "BK-0001");
    }

    function test_rejectsBadCondition() public {
        vm.expectRevert(abi.encodeWithSelector(BrickBox.BadCondition.selector, uint8(3)));
        vm.prank(vault);
        box.mint(alice, MARK3, "X", 3);
    }

    function test_redeemBurns() public {
        uint256 id = _mintTo(alice, "BK-0001");
        vm.expectEmit(true, true, false, true);
        emit BrickBox.RedeemRequested(id, alice, MARK3, "BK-0001", "ship-1");
        vm.prank(alice);
        box.redeem(id, "ship-1");
        assertEq(box.totalSupply(), 0);
        vm.expectRevert();
        box.ownerOf(id);
        // the serial stays used: a redeemed box can never be re-minted by mistake
        vm.expectRevert(abi.encodeWithSelector(BrickBox.SerialAlreadyUsed.selector, bytes32("BK-0001")));
        _mintTo(alice, "BK-0001");
    }

    function test_onlyHolderRedeems() public {
        uint256 id = _mintTo(alice, "BK-0001");
        vm.expectRevert(abi.encodeWithSelector(BrickBox.NotHolder.selector, id));
        vm.prank(eve);
        box.redeem(id, "x");
    }

    // ---------- Backed items ----------

    function _price(uint32 set, uint96 p) internal {
        uint32[] memory a = new uint32[](1);
        uint96[] memory b = new uint96[](1);
        a[0] = set;
        b[0] = p;
        vm.prank(vault);
        box.setPrices(a, b);
    }

    function _mintBacked(address to, uint96 amt) internal returns (uint256 id) {
        _price(76210, amt);
        usdg.mint(to, amt);
        vm.startPrank(to);
        usdg.approve(address(box), amt);
        id = box.mintBacked(76210, amt);
        vm.stopPrank();
    }

    function test_mintBackedLocksUsdg() public {
        uint256 id = _mintBacked(alice, 592e6);
        BrickBox.Box memory b = box.boxOf(id);
        assertEq(b.kind, box.BACKED());
        assertEq(b.collateral, 592e6);
        assertEq(usdg.balanceOf(address(box)), 592e6);
        assertEq(box.totalCollateral(), 592e6);
        assertEq(usdg.balanceOf(alice), 0);
        assertEq(box.ownerOf(id), alice);
    }

    function test_cannotMintUnpricedSet() public {
        usdg.mint(eve, 100e6);
        vm.startPrank(eve);
        usdg.approve(address(box), 100e6);
        vm.expectRevert(abi.encodeWithSelector(BrickBox.NotMintable.selector, uint32(12345)));
        box.mintBacked(12345, 100e6);
        vm.stopPrank();
    }

    function test_maxPriceProtectsMinter() public {
        _price(76210, 592e6);
        usdg.mint(eve, 1000e6);
        vm.prank(eve);
        usdg.approve(address(box), 1000e6);
        _price(76210, 900e6); // price moves before eve's tx lands
        vm.prank(eve);
        vm.expectRevert(abi.encodeWithSelector(BrickBox.PriceAboveMax.selector, 900e6, 592e6));
        box.mintBacked(76210, 592e6);
    }

    function test_onlyVaultSetsPrices() public {
        uint32[] memory a = new uint32[](1);
        uint96[] memory b = new uint96[](1);
        vm.prank(eve);
        vm.expectRevert();
        box.setPrices(a, b);
    }

    function test_priceChangeDoesNotTouchMintedTokens() public {
        uint256 id = _mintBacked(alice, 592e6);
        _price(76210, 1e6);
        vm.prank(alice);
        box.cashOut(id);
        assertEq(usdg.balanceOf(alice), 592e6);
    }

    function test_cannotConvertSomeoneElsesBacked() public {
        uint256 id = _mintBacked(alice, 592e6);
        vm.prank(vault);
        vm.expectRevert(abi.encodeWithSelector(BrickBox.NotHolder.selector, id));
        box.convertToVaulted(id, "BK-76210-1", 0);
    }

    function test_cashOutPaysHolder() public {
        uint256 id = _mintBacked(alice, 592e6);
        vm.prank(eve);
        vm.expectRevert(abi.encodeWithSelector(BrickBox.NotHolder.selector, id));
        box.cashOut(id);
        vm.prank(alice);
        box.cashOut(id);
        assertEq(usdg.balanceOf(alice), 592e6);
        assertEq(usdg.balanceOf(address(box)), 0);
        assertEq(box.totalCollateral(), 0);
        assertEq(box.totalSupply(), 0);
    }

    function test_backedCannotRedeemBoxAndVaultedCannotCashOut() public {
        uint256 b = _mintBacked(alice, 592e6);
        uint256 v = _mintTo(alice, "BK-0001");
        vm.startPrank(alice);
        vm.expectRevert(abi.encodeWithSelector(BrickBox.WrongKind.selector, b));
        box.redeem(b, "ship");
        vm.expectRevert(abi.encodeWithSelector(BrickBox.WrongKind.selector, v));
        box.cashOut(v);
        vm.stopPrank();
    }

    function test_convertToVaultedReleasesCollateral() public {
        uint256 id = _mintBacked(vault, 592e6);
        vm.prank(vault);
        box.convertToVaulted(id, "BK-76210-1", 0);
        BrickBox.Box memory b = box.boxOf(id);
        assertEq(b.kind, box.VAULTED());
        assertEq(b.collateral, 0);
        assertEq(b.serial, bytes32("BK-76210-1"));
        assertEq(usdg.balanceOf(vault), 592e6);
        assertEq(box.totalCollateral(), 0);
        vm.prank(vault);
        box.transferFrom(vault, alice, id);
        vm.prank(alice);
        box.redeem(id, "ship"); // now redeemable for the real box
        vm.prank(vault);
        vm.expectRevert(abi.encodeWithSelector(BrickBox.SerialAlreadyUsed.selector, bytes32("BK-76210-1")));
        box.mint(alice, 76210, "BK-76210-1", 0);
    }

    function test_convertOnlyBacked() public {
        uint256 v = _mintTo(vault, "BK-0001");
        vm.prank(vault);
        vm.expectRevert(abi.encodeWithSelector(BrickBox.WrongKind.selector, v));
        box.convertToVaulted(v, "BK-0002", 0);
    }

    function test_backedTradesOnMarket() public {
        uint256 id = _mintBacked(alice, 592e6);
        _list(id, 600e6);
        vm.prank(bob);
        market.buy(id, 600e6);
        assertEq(box.ownerOf(id), bob);
        vm.prank(bob);
        box.cashOut(id);
        assertEq(usdg.balanceOf(bob), 10_000e6 - 600e6 + 592e6);
    }

    function testFuzz_collateralAlwaysCovered(uint96 a, uint96 b) public {
        a = uint96(bound(a, 1, 1e15));
        b = uint96(bound(b, 1, 1e15));
        uint256 i1 = _mintBacked(alice, a);
        _mintBacked(bob, b);
        assertEq(usdg.balanceOf(address(box)), box.totalCollateral());
        vm.prank(alice);
        box.cashOut(i1);
        assertEq(usdg.balanceOf(address(box)), box.totalCollateral());
        assertEq(box.totalCollateral(), b);
    }

    // ---------- BrickMarket ----------

    function test_buyPaysSellerAndFee() public {
        uint256 id = _mintTo(alice, "BK-0001");
        _list(id, 150e6);
        vm.prank(bob);
        market.buy(id, 150e6);
        assertEq(box.ownerOf(id), bob);
        assertEq(usdg.balanceOf(alice), 147e6); // 98%
        assertEq(usdg.balanceOf(treasury), 3e6); // 2%
        assertEq(usdg.balanceOf(bob), 10_000e6 - 150e6);
        (address s,,) = market.listings(id);
        assertEq(s, address(0));
    }

    function test_listRequiresOwnershipAndApproval() public {
        uint256 id = _mintTo(alice, "BK-0001");
        vm.prank(eve);
        vm.expectRevert(BrickMarket.NotOwner.selector);
        market.list(id, 1e6);
        vm.prank(alice);
        vm.expectRevert(BrickMarket.NotApproved.selector);
        market.list(id, 1e6);
    }

    function test_buyerProtectedFromReprice() public {
        uint256 id = _mintTo(alice, "BK-0001");
        _list(id, 150e6);
        vm.prank(alice);
        market.list(id, 900e6); // seller front-runs with a higher price
        vm.prank(bob);
        vm.expectRevert(abi.encodeWithSelector(BrickMarket.PriceChanged.selector, 900e6, 150e6));
        market.buy(id, 150e6);
    }

    function test_staleListingAfterTransfer() public {
        uint256 id = _mintTo(alice, "BK-0001");
        _list(id, 150e6);
        vm.prank(alice);
        box.transferFrom(alice, eve, id);
        (address s, uint256 p) = market.activeListing(id);
        assertEq(s, address(0));
        assertEq(p, 0);
        vm.prank(bob);
        vm.expectRevert(BrickMarket.NotListed.selector);
        market.buy(id, 150e6);
        // anyone can clean the stale listing
        vm.prank(bob);
        market.cancel(id);
    }

    function test_listingDoesNotReviveWhenBoxComesBack() public {
        uint256 id = _mintTo(alice, "BK-0001");
        vm.startPrank(alice);
        box.setApprovalForAll(address(market), true);
        market.list(id, 150e6);
        box.transferFrom(alice, eve, id);
        vm.stopPrank();
        vm.prank(eve);
        box.transferFrom(eve, alice, id); // box back with alice, approval-for-all still on
        vm.prank(bob);
        vm.expectRevert(BrickMarket.NotListed.selector);
        market.buy(id, 150e6);
    }

    function test_staleListingAfterRedeem() public {
        uint256 id = _mintTo(alice, "BK-0001");
        _list(id, 150e6);
        vm.prank(alice);
        box.redeem(id, "ship");
        vm.prank(bob);
        vm.expectRevert(BrickMarket.NotListed.selector);
        market.buy(id, 150e6);
    }

    function test_onlySellerCancelsLiveListing() public {
        uint256 id = _mintTo(alice, "BK-0001");
        _list(id, 150e6);
        vm.prank(eve);
        vm.expectRevert(BrickMarket.NotOwner.selector);
        market.cancel(id);
        vm.prank(alice);
        market.cancel(id);
        vm.prank(bob);
        vm.expectRevert(BrickMarket.NotListed.selector);
        market.buy(id, 150e6);
    }

    function test_cannotBuyOwnListing() public {
        uint256 id = _mintTo(alice, "BK-0001");
        _list(id, 150e6);
        usdg.mint(alice, 1000e6);
        vm.startPrank(alice);
        usdg.approve(address(market), type(uint256).max);
        vm.expectRevert(BrickMarket.SelfBuy.selector);
        market.buy(id, 150e6);
        vm.stopPrank();
    }

    function test_feeCapAndOwnerOnly() public {
        vm.prank(eve);
        vm.expectRevert(abi.encodeWithSelector(Ownable.OwnableUnauthorizedAccount.selector, eve));
        market.setFee(100, eve);
        vm.prank(admin);
        vm.expectRevert(BrickMarket.FeeTooHigh.selector);
        market.setFee(501, treasury);
        vm.prank(admin);
        market.setFee(0, treasury);
        uint256 id = _mintTo(alice, "BK-0001");
        _list(id, 150e6);
        vm.prank(bob);
        market.buy(id, 150e6);
        assertEq(usdg.balanceOf(alice), 150e6);
    }

    function test_pauseBlocksTrading() public {
        uint256 id = _mintTo(alice, "BK-0001");
        _list(id, 150e6);
        vm.prank(admin);
        market.pause();
        vm.prank(bob);
        vm.expectRevert();
        market.buy(id, 150e6);
        vm.prank(admin);
        market.unpause();
        vm.prank(bob);
        market.buy(id, 150e6);
        assertEq(box.ownerOf(id), bob);
    }

    function testFuzz_feeMath(uint96 price) public {
        price = uint96(bound(price, 1, 10_000e6));
        uint256 id = _mintTo(alice, "BK-0001");
        _list(id, price);
        vm.prank(bob);
        market.buy(id, price);
        assertEq(usdg.balanceOf(alice) + usdg.balanceOf(treasury), price);
        assertEq(usdg.balanceOf(treasury), uint256(price) * 200 / 10_000);
    }
}

/// A contract buyer that cashes out its token from inside the mint callback, then mints again.
contract Reenter {
    BrickBox box;
    MockUSDG usdg;
    uint256 n;

    constructor(BrickBox b, MockUSDG u) {
        box = b;
        usdg = u;
    }

    function go() external {
        usdg.approve(address(box), type(uint256).max);
        box.mintBacked(76210, 100e6);
    }

    function onERC721Received(address, address, uint256 id, bytes calldata) external returns (bytes4) {
        if (n++ == 0) {
            box.cashOut(id);
            box.mintBacked(76210, 100e6);
        }
        return this.onERC721Received.selector;
    }
}
