// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {IERC721} from "@openzeppelin/contracts/token/ERC721/IERC721.sol";

interface IBrickBox is IERC721 {
    function moves(uint256 id) external view returns (uint256);
    function escrowsSale(uint256 id, address seller) external view returns (bool);
    function escrow(uint256 id, uint96 amount) external;
}
import {Ownable2Step, Ownable} from "@openzeppelin/contracts/access/Ownable2Step.sol";
import {Pausable} from "@openzeppelin/contracts/utils/Pausable.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";

/// @title BrickMarket
/// @notice Fixed-price marketplace for Brickable items (vaulted boxes and backed items), settled in USDG.
/// Non-custodial: the box token stays in the seller's wallet until someone buys it.
/// The physical box never moves; only ownership of the token does.
contract BrickMarket is Ownable2Step, Pausable, ReentrancyGuard {
    using SafeERC20 for IERC20;

    uint16 public constant MAX_FEE_BPS = 500; // fee can never exceed 5%

    IERC20 public immutable usdg;
    IBrickBox public immutable boxes;
    address public feeRecipient;
    uint16 public feeBps = 200; // 2%

    struct Listing {
        address seller;
        uint96 price; // in USDG base units (6 decimals)
        uint256 moves; // box transfer counter when listed
    }

    mapping(uint256 => Listing) public listings;

    event Listed(uint256 indexed id, address indexed seller, uint256 price);
    event Cancelled(uint256 indexed id, address indexed seller);
    event Sold(uint256 indexed id, address indexed seller, address indexed buyer, uint256 price, uint256 fee);
    event FeeChanged(uint16 feeBps, address feeRecipient);

    error NotOwner();
    error NotApproved();
    error NotListed();
    error ZeroPrice();
    error PriceChanged(uint256 current, uint256 maxPrice);
    error SelfBuy();
    error FeeTooHigh();
    error ZeroAddress();

    constructor(address owner_, IERC20 usdg_, IBrickBox boxes_, address feeRecipient_) Ownable(owner_) {
        if (address(usdg_) == address(0) || address(boxes_) == address(0) || feeRecipient_ == address(0)) {
            revert ZeroAddress();
        }
        usdg = usdg_;
        boxes = boxes_;
        feeRecipient = feeRecipient_;
    }

    /// @notice List (or reprice) a box you hold. Approve this contract on the box token first.
    function list(uint256 id, uint96 price) external whenNotPaused {
        if (price == 0) revert ZeroPrice();
        if (boxes.ownerOf(id) != msg.sender) revert NotOwner();
        if (boxes.getApproved(id) != address(this) && !boxes.isApprovedForAll(msg.sender, address(this))) {
            revert NotApproved();
        }
        listings[id] = Listing(msg.sender, price, boxes.moves(id));
        emit Listed(id, msg.sender, price);
    }

    function cancel(uint256 id) external {
        Listing memory l = listings[id];
        // The seller can cancel; anyone can clear a listing whose seller no longer holds the box.
        if (l.seller == address(0)) revert NotListed();
        if (l.seller != msg.sender && _live(l, id)) revert NotOwner();
        delete listings[id];
        emit Cancelled(id, l.seller);
    }

    /// @notice Buy a listed box. `maxPrice` protects the buyer if the seller reprices in the same block.
    function buy(uint256 id, uint256 maxPrice) external nonReentrant whenNotPaused {
        Listing memory l = listings[id];
        if (l.seller == address(0) || !_live(l, id)) revert NotListed();
        if (l.price > maxPrice) revert PriceChanged(l.price, maxPrice);
        if (l.seller == msg.sender) revert SelfBuy();

        delete listings[id];
        uint256 fee;
        if (boxes.escrowsSale(id, l.seller)) {
            // Brickable selling a real box: the full price is held in escrow by the box contract, no fee,
            // so the buyer can take all of it back until deliveries open.
            usdg.safeTransferFrom(msg.sender, address(boxes), l.price);
            boxes.escrow(id, l.price);
        } else {
            fee = (uint256(l.price) * feeBps) / 10_000;
            usdg.safeTransferFrom(msg.sender, l.seller, l.price - fee);
            if (fee > 0) usdg.safeTransferFrom(msg.sender, feeRecipient, fee);
        }
        boxes.safeTransferFrom(l.seller, msg.sender, id);
        emit Sold(id, l.seller, msg.sender, l.price, fee);
    }

    /// @notice A listing is live only if the seller still holds the box.
    function activeListing(uint256 id) external view returns (address seller, uint256 price) {
        Listing memory l = listings[id];
        if (l.seller != address(0) && _live(l, id)) return (l.seller, l.price);
        return (address(0), 0);
    }

    function setFee(uint16 bps, address recipient) external onlyOwner {
        if (bps > MAX_FEE_BPS) revert FeeTooHigh();
        if (recipient == address(0)) revert ZeroAddress();
        feeBps = bps;
        feeRecipient = recipient;
        emit FeeChanged(bps, recipient);
    }

    function pause() external onlyOwner {
        _pause();
    }

    function unpause() external onlyOwner {
        _unpause();
    }

    /// @dev Live = the seller still holds the item, it has not moved or changed since it was listed,
    /// and the market is still allowed to transfer it (so a live listing can always be bought).
    function _live(Listing memory l, uint256 id) private view returns (bool) {
        try boxes.ownerOf(id) returns (address o) {
            if (o != l.seller || boxes.moves(id) != l.moves) return false;
            return boxes.getApproved(id) == address(this) || boxes.isApprovedForAll(o, address(this));
        } catch {
            return false;
        }
    }
}
