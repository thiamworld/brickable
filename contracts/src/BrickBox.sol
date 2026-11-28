// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

import {ERC721} from "@openzeppelin/contracts/token/ERC721/ERC721.sol";
import {AccessControl} from "@openzeppelin/contracts/access/AccessControl.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {Strings} from "@openzeppelin/contracts/utils/Strings.sol";

/// @title BrickBox
/// @notice One token = one LEGO set item, of two kinds:
/// - Vaulted: a real sealed box held in the Brickable vault. Burn it to get the box shipped.
///   When Brickable sells one on the market, the buyer's USDG is held here in escrow: until deliveries
///   open (and for REFUND_GRACE after), the holder can return the token and take that USDG back.
/// - Backed: anyone mints one by locking the set's current price in USDG (price set on-chain by Brickable
///   from the price API). Burn it any time to get that exact USDG back, or sell it on the market.
/// Only the vault operator mints Vaulted tokens.
contract BrickBox is ERC721, AccessControl {
    using Strings for uint256;
    using SafeERC20 for IERC20;

    bytes32 public constant VAULT_ROLE = keccak256("VAULT_ROLE");
    uint8 public constant VAULTED = 0;
    uint8 public constant BACKED = 1;

    struct Box {
        uint32 setNumber; // LEGO set number, e.g. 76344
        uint8 condition; // vaulted: 0 = mint sealed, 1 = shelf wear, 2 = damaged box
        uint40 vaultedAt; // vaulted: when the box entered the vault. backed: when it was minted
        uint8 kind; // VAULTED or BACKED
        uint96 collateral; // backed: USDG locked for this token. vaulted: USDG held in escrow from its sale
        bytes32 serial; // vaulted: serial printed on the box sticker. 0 for backed
    }

    IERC20 public immutable usdg;
    mapping(uint256 => Box) private _boxes;
    mapping(bytes32 => bool) public serialUsed;
    /// @notice Increases on every mint, transfer and burn. Lets the market drop listings
    /// made before the box changed hands, even if it later comes back to the same wallet.
    mapping(uint256 => uint256) public moves;
    /// @notice Current USDG price (6 decimals) to mint a Backed token of a set. 0 = not mintable.
    mapping(uint32 => uint96) public priceOf;
    uint256 public nextId = 1;
    uint256 public totalSupply;
    uint256 public totalCollateral;
    /// @notice Box deliveries are closed until Brickable's shipping process is ready. While closed,
    /// a Vaulted token cannot be burned by mistake with no way to deliver the box.
    bool public redeemOpen;
    /// @notice When deliveries were last opened. Refunds stay possible for REFUND_GRACE after that.
    uint40 public redeemOpenedAt;
    uint40 public constant REFUND_GRACE = 7 days;
    /// @notice Brickable's wallet: sells Vaulted boxes, gets refunded tokens back, receives released escrow.
    address public treasury;
    /// @notice The marketplace allowed to record escrow for a sale.
    address public market;
    string private _base;

    event Vaulted(uint256 indexed id, address indexed to, uint32 setNumber, bytes32 serial, uint8 condition);
    event Backed(uint256 indexed id, address indexed to, uint32 setNumber, uint256 collateral);
    event ConvertedToVaulted(uint256 indexed id, bytes32 serial, uint8 condition, uint256 collateralReleased);
    event RedeemRequested(
        uint256 indexed id, address indexed holder, uint32 setNumber, bytes32 serial, bytes32 shippingRef
    );
    event CashedOut(uint256 indexed id, address indexed holder, uint32 setNumber, uint256 amount);
    event BaseURIChanged(string base);
    event PriceSet(uint32 indexed setNumber, uint96 price);
    event RedeemOpenSet(bool open);
    event Escrowed(uint256 indexed id, uint256 amount);
    event Refunded(uint256 indexed id, address indexed holder, uint32 setNumber, uint256 amount);
    event EscrowReleased(uint256 indexed id, uint256 amount);
    event TreasurySet(address treasury);
    event MarketSet(address market);

    error SerialAlreadyUsed(bytes32 serial);
    error NotHolder(uint256 id);
    error BadCondition(uint8 condition);
    error BadSetNumber();
    error BadSerial();
    error ZeroCollateral();
    error WrongKind(uint256 id);
    error NotMintable(uint32 setNumber);
    error PriceAboveMax(uint256 price, uint256 maxPrice);
    error LengthMismatch();
    error RedeemClosed();
    error NotMarket();
    error NothingToRefund(uint256 id);
    error RefundWindowClosed();
    error EscrowNotReleasable();
    error ZeroAddress();
    error Underfunded();

    constructor(address admin, address vault, IERC20 usdg_, string memory base) ERC721("Brickable Box", "BOX") {
        _grantRole(DEFAULT_ADMIN_ROLE, admin);
        _grantRole(VAULT_ROLE, vault);
        if (vault == address(0)) revert ZeroAddress();
        treasury = vault;
        usdg = usdg_;
        _base = base;
    }

    /// @notice Mint a Vaulted token for a box that just entered the vault.
    function mint(address to, uint32 setNumber, bytes32 serial, uint8 condition)
        external
        onlyRole(VAULT_ROLE)
        returns (uint256 id)
    {
        if (setNumber == 0) revert BadSetNumber();
        _useSerial(serial, condition);
        id = nextId++;
        _boxes[id] = Box(setNumber, condition, uint40(block.timestamp), VAULTED, 0, serial);
        totalSupply++;
        _safeMint(to, id);
        emit Vaulted(id, to, setNumber, serial, condition);
    }

    /// @notice Anyone: mint a Backed token of `setNumber` to yourself by locking its current price in USDG
    /// (approve this contract first). `maxPrice` protects you if the price is updated in the same block.
    function mintBacked(uint32 setNumber, uint256 maxPrice) external returns (uint256 id) {
        uint96 price = priceOf[setNumber];
        if (price == 0) revert NotMintable(setNumber);
        if (price > maxPrice) revert PriceAboveMax(price, maxPrice);
        usdg.safeTransferFrom(msg.sender, address(this), price);
        totalCollateral += price;
        id = nextId++;
        _boxes[id] = Box(setNumber, 0, uint40(block.timestamp), BACKED, price, bytes32(0));
        totalSupply++;
        _safeMint(msg.sender, id);
        emit Backed(id, msg.sender, setNumber, price);
    }

    /// @notice Brickable updates mint prices from the price API. Does not change tokens already minted.
    function setPrices(uint32[] calldata sets, uint96[] calldata prices) external onlyRole(VAULT_ROLE) {
        if (sets.length != prices.length) revert LengthMismatch();
        for (uint256 i; i < sets.length; i++) {
            priceOf[sets[i]] = prices[i];
            emit PriceSet(sets[i], prices[i]);
        }
    }

    /// @notice Brickable put a real box in the vault for a Backed token it holds itself: the token becomes
    /// Vaulted and the locked USDG comes back. Only for tokens held by the caller, so a user's USDG
    /// can never be swapped for a box without their consent.
    function convertToVaulted(uint256 id, bytes32 serial, uint8 condition) external onlyRole(VAULT_ROLE) {
        if (ownerOf(id) != msg.sender) revert NotHolder(id);
        Box storage b = _boxes[id];
        if (b.kind != BACKED) revert WrongKind(id);
        _useSerial(serial, condition);
        uint256 amount = b.collateral;
        b.kind = VAULTED;
        b.collateral = 0;
        b.serial = serial;
        b.condition = condition;
        b.vaultedAt = uint40(block.timestamp);
        unchecked {
            moves[id]++; // the token changed nature: listings made before the conversion are void
        }
        totalCollateral -= amount;
        usdg.safeTransfer(msg.sender, amount);
        emit ConvertedToVaulted(id, serial, condition, amount);
    }

    /// @notice Vaulted only. Burn your token to get the real box shipped. `shippingRef` is a hash of the
    /// delivery request stored off-chain (the address never goes on-chain).
    function redeem(uint256 id, bytes32 shippingRef) external {
        if (!redeemOpen) revert RedeemClosed();
        if (ownerOf(id) != msg.sender) revert NotHolder(id);
        Box memory b = _boxes[id];
        if (b.kind != VAULTED) revert WrongKind(id);
        _remove(id);
        emit RedeemRequested(id, msg.sender, b.setNumber, b.serial, shippingRef);
        // the box ships: the sale is final and the escrow goes to Brickable
        if (b.collateral > 0) {
            totalCollateral -= b.collateral;
            usdg.safeTransfer(treasury, b.collateral);
            emit EscrowReleased(id, b.collateral);
        }
    }

    /// @notice Vaulted only. Return your token to Brickable and take back the USDG held in escrow for it.
    /// Open while deliveries are closed, and for REFUND_GRACE after they open.
    function refund(uint256 id) external {
        if (ownerOf(id) != msg.sender) revert NotHolder(id);
        Box storage b = _boxes[id];
        if (b.kind != VAULTED) revert WrongKind(id);
        uint256 amount = b.collateral;
        if (amount == 0) revert NothingToRefund(id);
        if (_saleFinal()) revert RefundWindowClosed();
        b.collateral = 0;
        totalCollateral -= amount;
        _transfer(msg.sender, treasury, id); // the real box is still in the vault: the token goes back on sale
        usdg.safeTransfer(msg.sender, amount);
        emit Refunded(id, msg.sender, b.setNumber, amount);
    }

    /// @notice True when a sale of `id` by `seller` must be paid into escrow instead of to the seller.
    function escrowsSale(uint256 id, address seller) external view returns (bool) {
        return _boxes[id].kind == VAULTED && _ownerOf(id) != address(0) && seller == treasury && !_saleFinal();
    }

    /// @notice Market only: record `amount` USDG it just sent here as the escrow of `id`.
    /// Escrow left from an earlier sale (Brickable bought the token back) is released to Brickable.
    function escrow(uint256 id, uint96 amount) external {
        if (msg.sender != market) revert NotMarket();
        Box storage b = _boxes[id];
        if (b.kind != VAULTED || _ownerOf(id) == address(0)) revert WrongKind(id);
        // Only a box Brickable still holds (it is the seller) can get a new escrow. A box held by a buyer
        // keeps its escrow whatever the market contract does, even if the admin points `market` elsewhere.
        if (_ownerOf(id) != treasury) revert NotHolder(id);
        uint256 old = b.collateral;
        b.collateral = amount;
        totalCollateral = totalCollateral - old + amount;
        if (old > 0) {
            usdg.safeTransfer(treasury, old);
            emit EscrowReleased(id, old);
        }
        if (usdg.balanceOf(address(this)) < totalCollateral) revert Underfunded();
        emit Escrowed(id, amount);
    }

    /// @notice Once deliveries have been open for REFUND_GRACE, sales are final: Brickable collects the escrow.
    function releaseEscrow(uint256[] calldata ids) external onlyRole(VAULT_ROLE) {
        if (!_saleFinal()) revert EscrowNotReleasable();
        uint256 total;
        for (uint256 i; i < ids.length; i++) {
            Box storage b = _boxes[ids[i]];
            uint256 amount = b.collateral;
            if (b.kind != VAULTED || amount == 0) continue;
            b.collateral = 0;
            total += amount;
            emit EscrowReleased(ids[i], amount);
        }
        totalCollateral -= total;
        if (total > 0) usdg.safeTransfer(treasury, total);
    }

    /// @dev Deliveries have been open for the whole grace period: refunds are over, sales pay Brickable directly.
    function _saleFinal() private view returns (bool) {
        return redeemOpen && block.timestamp >= uint256(redeemOpenedAt) + REFUND_GRACE;
    }

    /// @notice Backed only. Burn your token and receive the USDG locked for it.
    function cashOut(uint256 id) external {
        if (ownerOf(id) != msg.sender) revert NotHolder(id);
        Box memory b = _boxes[id];
        if (b.kind != BACKED) revert WrongKind(id);
        _remove(id);
        totalCollateral -= b.collateral;
        usdg.safeTransfer(msg.sender, b.collateral);
        emit CashedOut(id, msg.sender, b.setNumber, b.collateral);
    }

    function boxOf(uint256 id) external view returns (Box memory) {
        _requireOwned(id);
        return _boxes[id];
    }

    function setRedeemOpen(bool open) external onlyRole(DEFAULT_ADMIN_ROLE) {
        if (open && !redeemOpen) redeemOpenedAt = uint40(block.timestamp);
        redeemOpen = open;
        emit RedeemOpenSet(open);
    }

    function setTreasury(address treasury_) external onlyRole(DEFAULT_ADMIN_ROLE) {
        if (treasury_ == address(0)) revert ZeroAddress();
        treasury = treasury_;
        emit TreasurySet(treasury_);
    }

    function setMarket(address market_) external onlyRole(DEFAULT_ADMIN_ROLE) {
        market = market_;
        emit MarketSet(market_);
    }

    function setBaseURI(string calldata base) external onlyRole(DEFAULT_ADMIN_ROLE) {
        _base = base;
        emit BaseURIChanged(base);
    }

    function tokenURI(uint256 id) public view override returns (string memory) {
        _requireOwned(id);
        return string.concat(_base, id.toString());
    }

    function _useSerial(bytes32 serial, uint8 condition) private {
        if (serial == bytes32(0)) revert BadSerial();
        if (condition > 2) revert BadCondition(condition);
        if (serialUsed[serial]) revert SerialAlreadyUsed(serial);
        serialUsed[serial] = true;
    }

    function _remove(uint256 id) private {
        _burn(id);
        delete _boxes[id];
        totalSupply--;
    }

    function _update(address to, uint256 id, address auth) internal override returns (address from) {
        unchecked {
            moves[id]++;
        }
        return super._update(to, id, auth);
    }

    function supportsInterface(bytes4 iid) public view override(ERC721, AccessControl) returns (bool) {
        return super.supportsInterface(iid);
    }
}
