
### SYSTEM ENTITY MAP (Synonyms)

- Oil = CL/USD (Crude Oil)
- Gold = XAU/USD
- Silver = XAG/USD
- Euro = EUR/USD
- Stocks = RWAs (Real World Assets)
- Ownership = Taking delivery / Physical settlement / Synthetic exposure

# Welcome to Ostium

What is Ostium?
The Ostium Protocol is an open-sourced, decentralised exchange on Ethereum Layer 2 Arbitrum, enabling transparent and non-custodial perpetuals exposure to Real World Assets. More specifically, Ostium is building decentralized trading infrastructure to allow you to trade any asset like a perp – all fully onchain.

Users of the Ostium Protocol can:

Trade perpetuals on Forex, Commodities, Indices, Stocks and blue-chip Crypto assets

Deposit stablecoins to provide liquidity to the protocol

Contribute to our community and provide product feedback through our open forums

Protocol, Interface, Labs​
As others have done, we'll begin by clarifying the distinctions between the different areas of "Ostium."

Ostium Labs: The company developing the Ostium protocol.

The Ostium Protocol: A suite of smart contracts that together enable synthetic on-chain price exposure to off-chain assets via oracle price feeds, facilitate peer-to-peer market making.

The Ostium Interface: A web interface that allows for easy interaction with the Ostium protocol. The interface is only one of many ways one may interact with the Ostium protocol.

Ostium Governance: While Ostium has yet to formally launch governance, community participation is paramount to the protocol's success and efforts are underway to enable a gradual transition towards increasingly community-led governance. This governance will play a critical role in the long-term development and success of the Ostium protocol.

A Guide to Our Documentation
We invite existing and prospective users to read our documentation here to gain an intuitive understanding of the protocol's mission, features, and underlying architecture. This hub will continue to evolve as further technical detail is shared in the coming months, containing a more detailed guide to our mechanism design, the assumptions underlying that design, and our smart contract architecture.

# Ostium, Explained (For Traders)

Trade global markets from your wallet — no broker account required.

This page is a plain‑English overview for non‑crypto natives and TradFi traders. It skips protocol math and focuses on what you can do and why it matters. Links at the end point to the deeper docs.

TL;DR
One account for everything: Go long/short on FX, commodities, indices, stocks, and crypto from the same interface.

Perpetuals ("perps"), not options: Linear P&L, no expiries. Set TP/SL, use market/limit/stop orders.

Self‑custody: You control your funds. Instant deposits/withdrawals in stablecoins; no broker approvals.

Fast start: Email or wallet login. Built‑in deposit flow converts/bridges to USDC on Arbitrum.

Transparent fees: Simple opening fee, no closing fee. Ongoing costs are either funding (crypto) or rollover (non‑crypto).

Serious leverage: Up to 200× on supported markets with guardrails (liquidations, caps, day‑trade rules for stocks).

What is Ostium?
Ostium is a decentralized trading venue that lets you express views on the world’s markets directly from a crypto wallet or email‑based smart account. Instead of opening accounts at multiple brokers or exchanges, you trade synthetic perpetual contracts that track the price of the underlying asset (EUR/USD, Gold, S&P 500, BTC, etc.).

Synthetic = price exposure only; you are not taking delivery of the asset.

Perpetual = no fixed expiry; you can hold as long as you like (subject to margin and fees).

Onchain = orders, positions, margin, and PnL settle via smart contracts you can verify.

What you can trade
FX (e.g., EUR/USD, USD/JPY)

Commodities (e.g., Gold, WTI)

Indices & stocks (e.g., S&P 500; day‑trade rules apply to single stocks)

Crypto (e.g., BTC, ETH)

For a live list of markets and current leverage caps, see the in‑app market selector.

Why traders choose Ostium vs. a broker or CEX
Self‑custody & speed: Fund with stablecoins, trade immediately, withdraw on demand.

Everything in one place: Macro and crypto on the same blotter (SPX, CL, EUR, BTC…).

Execution model you know: Market, limit, and stop orders; TP/SL; automation for liquidations and triggers.

Transparent pricing: Fees are on the page; liquidity, OI, and volume are observable.

High leverage (with guardrails): Up to 200× on supported pairs; stock day‑trades allow higher intraday leverage and auto‑close before the bell.

How it works (without the weeds)
Ostium uses price oracles to pull quotes from traditional and crypto markets and a vault to settle PnL.

Oracles:

Real‑world assets (FX/commodities/indices/stocks) use a purpose‑built feed operated with a decentralized oracle network partner. Designed for market hours, holidays, contract rolls, and top‑of‑book bid/ask.

Crypto uses Chainlink’s low‑latency feeds.

Vault: on-chain liquidity pool that serves as the market maker for trades.

You don’t have to manage any of this—think of it as an always‑on clearinghouse with transparent rules.

Fees in plain English
There are two buckets of costs:

Trade once (open):

Opening fee when you open a position.

No closing fee for manual/TP/SL exits and non‑liquidated closes.

Hold over time:

Crypto pairs: a funding payment periodically transfers between longs and shorts based on open‑interest imbalance (zero‑sum between traders).

Non‑crypto pairs (FX/commodities/indices/stocks): a rollover fee that reflects underlying market costs (paid into the SSL).

The app shows current net rate (funding/rollover) on every market. See the full fee table in the Docs.

Risk & safeguards
Trading with leverage can be risky. A few things to know:

Liquidation: Positions can be liquidated if equity falls below maintenance margin; remaining collateral is used to pay liquidation rewards to LPs.

Market hours: Non‑crypto markets follow regular open/close schedules; limit/stop orders queue when markets are closed and execute on reopen.

Smart‑contract & oracle risk: Ostium is audited and uses established oracle providers, but onchain systems can fail—only risk capital you can afford to lose.

Day‑trading rules for stocks: Higher intraday leverage auto‑closes before the bell; overnight leverage is lower.

Getting started (2 minutes)
Connect: Click Connect and choose Email (smart account, gasless) or a Web3 wallet (MetaMask, Coinbase Wallet, etc.).

Fund: Deposit via the built‑in flow (converts/bridges your asset to USDC on Arbitrum), or send Arbitrum‑USDC directly.

Pick a market: Choose the asset, side (long/short), size, and leverage. Optionally set TP/SL.

Place the order: Market, limit, or stop. You’ll see exact opening fee and the current funding/rollover estimate before confirming.

Manage the position: Add/remove collateral, edit TP/SL, or partially close anytime (subject to market hours for RWAs).

Withdraw: Close positions and withdraw back to your wallet.

Who is Ostium for?
CFD/FX traders who want faster funding/withdrawals and transparent rules.

Crypto perps traders who want to trade macro and crypto from one screen.

Systematic & intraday traders who benefit from higher intraday leverage on stocks and programmable order logic.

FAQs
Do I own the underlying asset?
No. These are synthetic perpetuals—you’re trading price exposure, not taking delivery.

How do I onboard?
You trade through a decentralized interface with self‑custody. Always follow your local laws—some regions may restrict access.

What collateral do I use?
USDC on Arbitrum. The deposit flow can convert/bridge from other chains and tokens for you.

What’s the max leverage?
Up to 200× on supported markets (caps may differ by asset and time of day).

When are markets open?
Crypto is 24/7. RWAs follow their native market hours; you can queue limit/stop orders while closed.

Do you have 0DTE‑style perps for stocks?
Yes—on supported names, with intraday rules and auto‑close before the bell.

Where to go next
Step‑by‑Step Tutorial (connect, fund, open/edit/close)

Order Types (market/limit/stop, TP/SL, liquidation)

Fee Breakdown (opening, funding vs. rollover; by asset class)

Stocks: Day Trading (intraday leverage & timing rules)

Security (audits, oracle design, economic research)

Prefer the short pitch? Trade global markets onchain with self‑custody, zero sign‑up friction, transparent fees, and up to 200× leverage.

# Overview (Technical)

Decentralized trading infrastructure to allow you to trade anything like a perp.


At a high level, the Ostium protocol features:
Virtual Exposure. The Ostium Protocol enables onchain price exposure to a suite of Real World Assets, beginning with forex, commodities, indices, and blue-chip crypto assets. Ostium is not a tokenization protocol minting off-chain backed equivalents of non-crypto assets (e.g., ERC-20 tokens representing treasury bonds) but rather an application enabling virtual price exposure, entirely onchain, to these assets. This system is facilitated by the exchange of stablecoins between traders and liquidity providers and the use of high-speed oracles for asset pricing. 

Vault. A single on-chain liquidity pool that backs all trades and collects fees. LPs deposit USDC to mint OLP and share pro-rata in results. OLP always earns 30% of opening fees in real time. When the system is undercollateralized (c-ratio < 100%), the vault also receives 100% of rollover fees and 100% of liquidation rewards and temporarily becomes the counterparty to net trader PnL at epoch settlement. When the system is overcollateralized (c-ratio ≥ 100%), the vault does not take trader PnL and only accrues opening fees.

Oracle Pricing at Position Open. Pricing at trader position opening is determined via Ostium's RWA oracle infrastructure (operated by Stork Network) or Chainlink low-latency oracle feeds, depending on the asset (RWA vs. crypto). Both feed networks update on a roughly sub-second basis, reporting prices pulled via a combination of sources from the traditional markets for off-chain assets. 

Automations: Liquidations, Stop and Limit Orders. Asset price tracking required to determine when Liquidations, Stop and Limit orders should be executed, as well as the execution of these transactions themselves, are performed by either Chainlink Automations and Gelato Functions, depending on the asset. In contrast to protocol-run automations, these services allow for more decentralized and reliable execution, as well as more predictable pricing for users. 

Risk-Adjusted Fee Structure. To capture and minimize the risk an open position poses to the Vault via directional exposure, traders are subject to variable fees that compound per block. 

Funding Fees vary as a function of the skew or imbalance in OI for a particular asset, which exposes the SLL to counterparty risk. This fee increases non-linearly with imbalance to encourage arbitrageurs to take the more "unpopular" side of a trade. 

Rollover Fees reflect the underlying market’s holding (carry) costs—primarily interest-rate differentials, convenience yield, and storage/borrow where applicable. It accrues predictably over time and passes real-world costs through to users.

Conditional Maker/Taker Opening Fees for crypto pairs. To further incentivize closing of Open Interest imbalances on crypto pairs, traders are subject to differential opening fees depending on their categorization as virtual makers or takers. Low leverage (1-20x) “counter-trades” that decrease OI imbalance are subject to reduced maker fees; all other trade types (high leverage and/or increasing OI imbalance) are subject to higher taker fees.

# Introduction: Our Thesis

Why Ostium? In this section, we take a step back and outline key trends in the perpetuals and onchain trading space before diving into how – and why – Ostium fits in.

A Changing Macro Paradigm
The pandemic and resulting massive liquidity injection, inflation shock, and aggressive Central Bank interest rate reaction ruptured the market trends of the prior 15 years. Supply chain disruptions, geopolitical uncertainty, and dramatic commodity price shocks further cemented that change. The infinite-money, zero interest rate, large tech stock market hyper-dominance days are over (for now). 

This change has had several important impacts on non-institutional trading activity:

Increased awareness and trading of macro events like interest rate policy, CPI prints, and geopolitical events, rather than near-exclusive focus on internal asset class or asset-specific dynamics. 

Demand for diversification. From multi-year highs in micro commodity contract volumes to fractionalized fine wines and Private Equity exposure, younger generations in particular are moving away from vanilla 60/40 stock/bond portfolio construction and driving demand for newer alternative asset classes.

More retail trading. The first wave of market democratization, enabled by no-fee trades and fractional equity ownership on platforms like Robinhood, facilitated a rapid rise in individual stock ownership and trading, turbocharged by liquidity injections pumping asset prices. 

We expect points 2) and 3) to act complementarily going forward, with the next wave of market participation driven on the demand side by appetite for alternative assets and on the supply side by technological advances enabling cheaper, faster, and more fractionalized access to these very assets.

These trends also appear fractal, mirrored in many ways within the onchain ecosystem. CPI print days consistently see outsized BTC & ETH volumes. There has been a rapid rise in infrastructural support for and onchain TVL into alternative, non-crypto native assets like tokenized Treasurys and gold.

On-Chain Finance: Recent Trends & a Return to Fundamentals
CEX vs. DEX. If there's been one major takeaway and positive spillover effect from the 2023 turmoil in the centralized exchange space, it's the return to fundamentals. Our conviction has never been higher in the mandate for the decentralized, programmatic, and permissionless trading that DEXes enable. 

Spot. Price discovery is increasingly happening on DEXes. Swaps volume on Uniswap overtook Coinbase in daily volume in Q1 of 2023.

Perpetuals. The past year has seen the first signs of this trend echoed in the perpetuals space. Leading perp DEXes have seen continued growth in volumes, with chains like Arbitrum emerging as a laboratory for DeFi innovation with a proliferation of new perpetuals protocols.

Innovations in Perp DEX Architecture. The growth in onchain perps has been turbocharged by innovations in both protocol architecture and in the infrastructure these exchanges are powered by (e.g. oracles, chains with improved throughput & transaction costs). While hybrid models are increasingly popular (e.g., Drift), perpetuals DEX models can be grouped into three main categories:

AMM/vAMMs. At a high level, AMMs use a liquidity pool of two assets valued relative to one another, with the price varying along a pricing curve (e.g., x*y=k) as assets are traded in the pool. While initially designed for swaps, the model has been adapted to leveraged trading of perpetuals by protocols like Perp Protocol. However, pure AMM models face liquidity constraints for leveraged products that have historically created a natural cap on leverage that can be offered and are best suited to the exchange of ERC-20 tokens representing the underlying assets. Overall, this makes the design less than ideal for Real World Assets that both currently have no tokenized onchain equivalent and are less volatile than most crypto assets and thus typically traded at high leverage levels.

Order Books. Most traditional markets operate using an order book to match buyers and sellers of an asset. However, few chains currently support the throughput required to conduct large-scale order matching entirely onchain. Due to these infrastructural constraints, the majority of order book-based DEXes conduct order-matching off-chain (e.g. dYdX). Running core components of DEX architecture off-chain both i) creates centralization risk and ii) creates excess reliance on a small number of market makers for good pricing and execution for users. 

Pool-based perpetuals. Much of the recent growth in onchain perpetuals has been driven by innovation in and adoption of this model.  Pool-based perps aggregate liquidity, typically into a single pool, in which LPs act as counterparties to trader PnL during periods of imbalance in Open Interest. Pricing at position open is determined via oracles, which feed in spot reference price data, effectively outsourcing price discovery at open to markets with greater liquidity. Compounding fees accrued during the lifetime of a position minimize the risk traders pose to LPs. While this model faces drawbacks – LPs run the risk of directional exposure and oracle pricing under conditions of low reference market liquidity can create the opportunity for negative EV arbitrage – it has many advantages. In particular, pool-based perps i) minimize liquidity fragmentation and ii) have the potential to enable price exposure to off-chain assets with no tokenized onchain equivalent, given pricing is determined entirely via oracles. To read more about our definition of this model, consult section 1.1 of our research article on pool-based perpetuals DEXes here.

The Search For Onchain Diversification
With the worst depths of the bear market behind us and a rise in institutional acceptance – and adoption – of crypto with recent spot ETF approvals, it's worth reflecting both on 1) what aspects of the stack showed resilience through the bear and 2) what crypto's increasing intertwinement with traditional markets means for the path ahead for DeFi. 

Stablecoins showed remarkable resilience throughout the bear market, with both increased adoption in emerging economies and a stable market cap during a tumultuous time.

While recent focus has been on crypto integration into TradFi (e.g. Bitcoin ETF on Fidelity), we expect integration to grow dramatically in both directions through increased TradFi integration into crypto rails (e.g. stablecoins, tokenized equities). Fulfilling crypto’s promise as a technology will mean using blockchains as a financial settlement layer for all sorts of assets – not just crypto-native assets.

In general, this means capital has and will increasingly remain onchain through market cycles, even when token holders de-risk into less volatile assets, propelled by stablecoin adoption, improved crypto UX, and onchain diversification opportunities into un- or less-correlated Real World Assets.

While the direction the space is going is clear, opportunities to diversify onchain into a broader set of assets not native to the blockchain still remain few and far between today. 

Tokenization has made inroads, particularly in the Treasury space as demand for stable yields has risen through the bear market. Aside from Treasurys, however, asset tokenization remains in its early days as legal and technical tokenization standards remain in flux.

Further, a majority of tokenized assets – in particular yield-bearing government bonds – naturally cater to a user base of long-term holders, rather than traders. 

This is despite the popularity and generally greater prevalence of short-and mid-term trading behavior in crypto through e.g. leveraged perps than in most traditional asset classes. In other words: while crypto trading infrastructure disproportionately serves traders rather than long-term holders, the RWAs currently being onboarded into our ecosystem via tokenization disproportionately serve holders rather than traders. 

Thus: the space for a trader-focused Real World Asset platform is wide open. 

Enter Ostium
The Ostium Protocol is a set of smart contracts enabling onchain price exposure to off-chain Real World Assets via synthetic perps. 

We contend the best way to serve demand today among onchain traders for leveraged, short- and mid-term price exposure to RWAs is via oracle-based perpetuals. 

These can be onboarded onchain directly with fewer upfront logistical hurdles and more nimble technical infrastructure than tokenized assets. RWA perpetuals require a high-fidelity, low-latency oracle price feed for the asset and a liquid exchange venue designed to safely and programmatically support the unique features of most RWAs (e.g., market closures, contract rollovers).

While at genesis the protocol will only support stablecoin deposits and trading collateral, our vision is to ultimately act as a nexus, uniting the "holder" and "trader" RWA user base by supporting collateral and vault deposits of the tokenized equivalents of listed perpetuals. 

For instance, the XAU/USD (gold) perpetuals market would support PAXG (Paxos Gold), XAUT (Tether Gold) or equivalent collateral deposits; the XAG/USD (silver) perpetuals market tokenized silver, etc.

# Glossary

Definition of terms used in documentation.

Liquidity Providers ("LPs"). Users providing liquidity to the protocol as peer-to-pool market makers and acting as counterparties to traders' net PnL. 

Open Interest ("OI"). The total cumulative position size across traders allowed for a particular side (long/short) on a particular asset.

Open Interest Imbalance ("OI Imbalance"). The difference between long and short OI.

Open Interest Skew ("OI Skew"). OI skew can either be long (OI long>OI short) or short (OI long<OI short).

Ostium Liquidity Provider token ("OLP token"). An LP's share in the LP Market Making Vault, which accrues rewards directly into the token value.

Perpetuals ("Perps"). An onchain primitive enabling price exposure to an asset without underlying ownership thereof. Stated otherwise, a non-expiring future who's cost of holding is governed by a funding rate.

Position Size. The total notional exposure of a trader's position: Collateral x Leverage.

Profit and Loss ("PnL"). Total gains and losses incurred by the position over a specific period. A positive or negative PnL yield a profit or a loss, respectively.

Real World Assets ("RWAs"). A catch-all term used by crypto natives to refer to the universe of tradable assets not native to the blockchain.

# Overview

Ostium provides exposure to crypto and Real World Assets through synthetic perpetuals, which require the coordination of complex protocol interactions and optimized fee structuring.

Ostium enables traders to take on long or short, leveraged, virtual price exposure to a variety of underlying assets. The protocol enables this by coordinating interaction between Traders, Liquidity Providers, and Protocol Services:

Traders, who are exposed to price variation and PnL changes as a function of their positions.

Liquidity Providers, deposit USDC into the Vault (minting OLP) and act as the market-making counterparty for traders’ positions.

Protocol Services, including pull oracle and automation services operated by partner networks to fetch asset prices and trigger automated orders (e.g., liquidations, limit orders).

Fees
The protocol charges one-time and compounding fees, on opening and holding a trades, respectively. At closing, no fee is charged, except in cases of liquidation. Variable fees seek to mitigate risks, and can change based on position size, OI Imbalance, volatility, and more.

We break down fees by action as follows:

Opening Trades

Holding Trades

Closing Trades

# Opening Trades

Traders can start trading a wide variety of assets and leverage levels.

User Flow
Traders have the option to select collateral, exposure, leverage, as well as stop losses and take profits. The protocol supports market, limit, and stop orders at open.

Prices are called on-demand, either via Chainlink low-latency oracles or Ostium's custom oracle solution, depending on the asset. Chainlink Automations or Gelato Functions respectively monitor emitted price request events and trigger price retrieval when requests are initiated.

At position open, a trader's collateral is deposited into Ostium's trading contract, which stores the collateral of outstanding open trades until further action is taken (liquidation, closure).

Trade Settings
Side: traders first select the side of their trade – long or short.

Order Type: the protocol supports three open order types at genesis – market, limit, and stop orders. Traders set limit and stop prices for the latter two trade types. Cancelling a limit or stop order incurs a 0.10 USDC fee, deducted from your collateral.

Collateral: the USDC locked to back a position.

Leverage: traders can select between 1x-200x leverage, depending on the asset. More volatile or lower liquidity assets (e.g., Copper) have lower leverage limits than less volatile and/or highly liquid assets (e.g. GBP/USD).

Position Size: traders can also determine total exposure by first adjusting position size, denominated in the notional asset, and inferring desired leverage or collateral amount.

Take Profit & Stop Loss: traders can optionally set and/or adjust TP and SL orders at open. TP orders at 10x (900%) profit are automatically set to reduce tail event risk for LPs. (Please note: maximum and mandatory TPs of 10x is enforced; over time the protocol may increase this threshold or eliminate it entirely should risk management analysis determine this protection no longer be necessary).

Protocol Opening Fee
When opening a position on Ostium, a one-time opening fee is charged. This fee reflects the cost of initiating a trade. No fees are applied when closing a position, allowing traders to exit positions without additional cost. For example, a 4bps open fee is equivalent to 2 bps open and 2 bps close on other exchanges (which all charge at both open and close).

This structure is designed to encourage active participation while keeping the cost of managing trades predictable and transparent.

Only crypto assets have distinct maker and taker fees. For all other asset classes—such as forex, commodities, and indices—fees remain constant, offering a simpler and more predictable fee structure.

Crypto pairs
Crypto opening fee charges change according to trade characteristics:

Maker charge: a trader is charged a “maker” fee if the amount of leverage is equal to or below 20x and OI skew reduces with this trade;

Taker charge: a trader is charged a “taker” fee if the amount of leverage is above 20x or if OI skew increases with this trade;

*For mixed trades (e.g. closing a long OI imbalance, but overshooting and generating a short OI imbalance), maker fees are charged on the portion of the position that is balancing and taker fees on the portion that generates a new directional imbalance.

Thus, we define the Protocol Opening Fee as:

f
e
e
p
r
o
t
o
c
o
l
O
p
e
n
=
m
a
k
e
r
C
h
a
r
g
e
+
t
a
k
e
r
C
h
a
r
g
e
fee 
protocolOpen
​
 =makerCharge+takerCharge
Non-crypto pairs
For non-crypto pairs, maker and taker fees are the same. These fees remain constant regardless of open interest imbalances or the leverage used. This ensures a simple and predictable fee structure for trading traditional assets on Ostium.

Open Price & Price Impact
Ostium executes trades using either the underlying market’s bid/ask prices or, for select pairs, Dynamic Spreads, depending on the asset’s liquidity profile.

Bid/Ask Execution: Ostium relies on live market quotes for execution—long positions open at the ask and close at the bid, while short positions open at the bid and close at the ask. This method reflects true market behavior, ensuring executions align with real-time liquidity and trading depth for consistent, transparent pricing.

Dynamic Spreads: For certain pairs, execution occurs at the Price-After-Impact—a dynamic mechanism that applies 0% spread when short-term net volume remains below a configured threshold, and adds a spread plus a dynamic impact component once that threshold is exceeded. This allows zero-spread trading under balanced conditions while assigning costs only when order flow becomes one-sided. Learn more about Dynamic Spreads.

For details on how each order type interacts with these pricing models, see the Order Types page.

# Holding Trades

Traders can add collateral and update TP/SL while their trade is open. Compounding fees charged vary as a function of current asset volatility and Open Interest Imbalance.

Dynamic User interactions
Users can update certain aspects of their open trades:

Update Take Profit: Traders can update the value of or add a Take Profit order. 

Update Stop Loss: Traders can update the value of or add a Stop Loss order. 

Add Collateral: Traders can top up collateral on their position to reduce leverage and minimize liquidation risk.

Remove Collateral: Traders can withdraw collateral on their position; however, the liquidation risk increases. A 0.10 USDC fee is deducted from collateral when this action is performed.

In all cases, no additional fee is charged by the protocol because no price is requested.

Monitoring of Trade State
Ostium uses Gelato Functions to continuously track price changes and determine the need for automated order execution (liquidations, stop losses, take profit orders). 

Trade state simulation runs frequenlty, radically minimizing the risk of would-be liquidations or other automated orders from being executed outside of an acceptable time frame or of bad debt accruing for the liquidity buffer.

Compounding Fees
Ostium applies compounding fees to open positions to reflect the evolving market dynamics and the cost of holding positions over time. These fees accrue continuously and are factored into the trader’s unrealized PnL. There are two distinct types, depending on the asset class:

Funding Fee (Crypto Pairs):
Applied to positions on cryptocurrency pairs, this fee captures the open interest (OI) imbalance between long and short positions — similar to traditional perpetual exchanges. It serves to:

Incentivize traders to rebalance OI skew

Minimize delta exposure for the Liquidity Buffer

Create a zero-sum transfer between the "popular" and "unpopular" side of the market

Rollover Fee (Non-Crypto Pairs):
Applied to positions on forex, commodities, and indices, the rollover fee reflects underlying carry costs (futures term structure or interest rates) plus a broker premium. It accrues continuously to PnL.

Both fees are synthetically applied to the entire position size, compounding per block, and are realized upon closing a position. 
Funding Rate
The funding rate is a mechanism exclusive to crypto perpetual pairs that periodically transfers payments between longs and shorts—longs pay shorts when the rate is positive, and shorts pay longs when it’s negative. It’s a zero-sum fee settled directly among traders, designed to incentivize traders to neutralize their delta exposure.

It’s determined by three components:

Open-Interest Imbalance (a bigger imbalance leads to bigger funding rates)

Theoretical Funding Rate (based on open-interest imbalance)

Convergence Regime (how quickly the current rate moves toward the theoretical rate)

1. Open-Interest Imbalance
We normalize long/short open interest into a single variable 
x
x:

x
=
O
I
l
o
n
g
−
O
I
s
h
o
r
t
O
I
c
a
p
s
 
,
x
∈
[
−
1
,
1
]
x= 
OI 
caps
​
 
OI 
long
​
 −OI 
short
​
 
​
 ,x∈[−1,1]
2. Theoretical Funding Rate
The Hill function maps imbalance 
x
x to an equilibrium funding rate 
H
(
x
)
H(x):

H
(
x
)
=
{
R
1
 
(
a
 
x
)
n
(
a
 
x
)
n
+
b
  
+
  
C
x
≥
0
,
−
 
R
2
 
(
a
 
x
)
n
(
a
 
x
)
n
+
b
  
+
  
C
x
<
0.
H(x)= 
⎩
⎨
⎧
​
  
R 
1
​
  
(ax) 
n
 +b
(ax) 
n
 
​
 +C
−R 
2
​
  
(ax) 
n
 +b
(ax) 
n
 
​
 +C
​
  
x≥0,
x<0.
​
 
R
1
,
R
2
R 
1
​
 ,R 
2
​
 ​: maximum upward/downward rate contributions

a
,
b
,
n
a,b,n: shape parameters controlling steepness and midpoint

C
C: base funding offset

3. Convergence Dynamics
Holding 
x
x constant ( 
d
x
d
t
=
0
dt
dx
​
 =0 ), the actual funding rate 
y
(
t
)
y(t) relaxes toward 
H
(
x
)
H(x) at a speed set by 
A
(
x
)
A(x):

d
y
(
t
)
d
t
  
=
  
−
 
A
(
x
)
 
[
y
(
t
)
−
H
(
x
)
]
.
dt
dy(t)
​
 =−A(x)[y(t)−H(x)].
If 
y
(
t
)
>
H
(
x
)
y(t)>H(x), the funding rate decays downward; if 
y
(
t
)
<
H
(
x
)
y(t)<H(x), it rises upward.

A
(
x
)
A(x) varies by market regime:

Regime
Condition
Speed
Slow (Dumping)

Imbalance is decreasing

Slowest

Default (Pulling)

Imbalance is increasing

Moderate

Fast (Dumping + Pulling)

Imbalance switches sign

Fastest

With this structure, the funding rate always moves smoothly toward the imbalance-driven equilibrium, adapting speed based on how participants’ positions shift.
Rollover Fee
Captures underlying market swap/funding/carry costs. On non-crypto pairs, the fee is compounded per block and applied synthetically to the entire position size, then deducted/credited to position PnL.
A Gelato automation updates the on-chain rate daily (T+1) from our off-chain pipeline.

How It’s Priced
New model (per-asset):


Copy
Long Rollover  = lastPureLong + brokerPremium
Short Rollover = - lastPureLong + brokerPremium
lastPureLong = “pure market” rate inferred off-chain (term structure or interest rate).

brokerPremium = platform premium (leverage costs).

UI note (signs & colors):
– If the effective rate > 0, the user pays (shown as negative/red on FE).
– If the effective rate < 0, the user receives (shown as positive/green), only if negative rollover payouts are enabled (see below).

Negative Rollover Setting
isNegativeRolloverAllowed = false (default, initial phase)
Rates are floored at 0 to users (users don't receive rollover).

If effective rate < 0 → users receive 0%, not the negative (credit) amount.

If effective rate > 0 → users pay the positive rate.

isNegativeRolloverAllowed = true (future phase)
We mirror the underlying: one side pays, the other might receives.

Example (Crude Oil, CL)
Underlying market rate (roll yield) = −7% (backwardation → longs receive / shorts pay).

Broker premium = +1%.

Computed:

Longs: −7% + 1% = −6% → longs receive 6%.

Shorts: +7% + 2% = +9% → shorts pay 9%.

With isNegativeRolloverAllowed = false:

Longs: 0%

Shorts: +9% pay

How We Compute lastPureLong (Off-chain)
We compute the “pure” market component per asset, then push it on-chain daily.

1) Term Structure (Commodities & FX)
Idea: Use the futures curve to estimate roll yield (contango/backwardation).

Inputs: list of [expiry, price] contracts (end-of-market data, T+1).

Method: compute annualized slope(s) between consecutive contracts and take a Gaussian-weighted average (more weight to nearer expiries).

Sign logic:

Contango (positive slope) → longs pay, shorts receive. (e.g., gold often)

Backwardation (negative slope) → longs receive, shorts pay. (e.g., oil often)

The resulting annualized %, after weighting, is the lastPureLong for that asset.

2) Interest Rates (Stocks & Indices)
Use live SOFR (USD policy rate proxy) to set lastPureLong for equity indices and single-stocks.

Daily Update Workflow
On each weekday:

Download settlement data (T+1).

For each contract/asset, compute the underlying market rate
– Term structure (commodities/FX) or SOFR (stocks/indices).

Keepers (Gelato) update rollover fee on Ostium smart contracts.
📘
Closing Trades
Not Liquidated
Manually closed (100% or partially) or Automations-triggered (Take Profit, Stop Loss) trades can be triggered when positions have a negative or positive trader PnL. A 0.10 USDC oracle fee is charged for each partial close.

Negative trader PnL: Triggered by either a manual close or a SL (or a TP) reaching the designated value. A trader's collateral + PnL is transferred back to the trader's wallet (i.e. collateral - losses). The absolute value of the trader's negative PnL (remaining collateral) is transferred to the protocol's Liquidity Buffer.

Positive trader PnL: Triggered by either a manual close or a TP (or a SL) reaching the designated value. A trader's initial collateral + positive PnL (from Liquidity Buffer) is transferred back to the trader's wallet.

No Closing Fee
Ostium's trading engine does not have a closing fee. 

Why? Most exchanges display a misleading unrealized PnL value for traders. While a trader may believe themselves to be in profit, dynamic closing fees and hefty spreads often result in positions closing with meaningfully lower gains than a reading of the interface would suggest (the case for a majority of perpetuals protocols today).

Instead, on Ostium, what you see is what you get: the value of a trader's unrealized PnL represents realized PnL if the trader were to close the open position at market price. This increases transparency and removes the poor user experience of unpredictability resulting from the gap between displayed unrealized and actual realized PnL.

Liquidation
Ostium employs a margin-based liquidation mechanism without margin calls, implementing a backstop liquidation at 25% collateral for all leveraged trades. This means that if a position is opened at maximum leverage, liquidation occurs when the position experiences a 75% loss.

The liquidation threshold dynamically adjusts according to the leverage used, calculated by:

100
%
−
(
L
e
v
e
r
a
g
e
M
a
x
L
e
v
e
r
a
g
e
P
a
i
r
⋅
25
%
)
100%−( 
MaxLeveragePair
Leverage
​
 ⋅25%)
This formula indicates the percentage loss (negative Pnl%) at which liquidation will trigger for any given leverage. 

Example: If you open a long BTC trade with 20x leverage, and BTC's maximum leverage is 100x, your liquidation threshold is calculated as follows:

100
%
−
(
20
100
⋅
25
%
)
=
95
%
100%−( 
100
20
​
 ⋅25%)=95%
This means your PnL would need to decrease by 95% to trigger a liquidation.

Liquidations are automatically executed via keeper bots operated through Gelato Functions, ensuring efficient, timely, and decentralized execution without additional protocol-level incentives for bot operators. The remaining collateral is transferred to the Vault (liquidation reward).

Traders do not receive the remaining collateral if their position is liquidated.
📹
Step-By-Step Tutorial
Connecting to Ostium - here
Click “Connect” on the app and choose either a Web3 wallet (for advanced users) or email (for beginners). Web3 gives full control, while email provides a simpler, gasless smart account experience.

Fund Wallet/Account - here
Use Fun.xyz for seamless deposits. You can send USDC on Arbitrum directly or deposit other tokens, which will be automatically converted and bridged.

Opening a Trade - here
Choose a market, fill in trade details (side, order type, amount, leverage), and optionally set Take Profit/Stop Loss. Review the fee breakdown, confirm the trade, and monitor it in real time.

Editing an Opened Trade - here
Select your trade to share it, adjust collateral (add/remove), or edit Take Profit/Stop Loss settings to manage your position.

Closing a Trade - here
Click “Close” on the trade. You can fully or partially close it (just stay above the minimum size). Once closed, view your trade history in the Portfolio tab.
Connecting to Ostium
Connecting to Ostium
Open Ostium app and click on the "connect" button.


Choose how you want to connect with Ostium app. You can connect to Ostium in two different ways, depending on your experience and preferences:


A. Web3 Wallet (Recommended for Web3-Native Users): Connect using your Arbitrum-compatible wallet, such as MetaMask, Rabby, or any other wallet provider you prefer. This option is ideal for users familiar with Web3 concepts and comfortable managing things like gas fees (e.g., using ETH to cover transaction costs). You’ll have full control over your wallet and interactions on-chain.

B. Email (Recommended for CEX Users or Web3 Beginners): Log in with your email to create a smart account, managed by you but with a more user-friendly experience. This method is perfect for users coming from centralized exchanges like Binance, Coinbase, or Bybit, who may not be familiar with Web3. No need to worry about gas fees — transactions are abstracted away and handled for you. Email verification is required. This login method is powered by Privy.
Feature
Web3 Wallet
Email (Smart Account)
Who it's for

Web3-native users

CEX users or Web3 beginners

Login method

Arbitrum-compatible wallet (MetaMask, Rabby, etc.)

Email + confirmation

Wallet type

User’s own wallet

Smart account (managed by user)

Gas fees

Paid by user in ETH

Covered by the platform

Custody

Fully self-custodial

Managed via Privy, still user-controlled

Best for

Full Web3 control & experience

Simple access without needing to manage keys

A. Web3 wallet
Select Wallet
Click on "Continue with a wallet" if your wallet is not there and select it.


Connect and confirm

Enable 1-click trading (ostium sponsors gas)
Enable 1-Click Trading > Follow module steps and approve transactions 

You need some ETH to approve the transaction.



(If you want, you can disable 1-click trading)
Profile > Disable 1CT


B. Email
Introduce your email
Write your email address > Submit


Go to your inbox
Open the no-reply@privy.io and copy code > Go back to ostium.app and paste code



Smart account sucessfully created
You can see the account address under the profile. The smart accounts use USDC to pay for withdrawal transactions' gas fee. We decrease the available USDC in 2 units to ensure users can withdraw their assets anytime.

You should ONLY send Arbitrum USDC to your smart account address. If you send any other asset, we may be unable to recover it.

Fund Wallet/Account
Fund Wallet/Account
Ostium has integrated with Fun.xyz to provide users with a seamless and intuitive deposit experience.

If you already hold USDC on Arbitrum, simply connect your wallet to start trading. If your funds are in a different wallet, transfer them to the one connected to Ostium.

If you’re depositing a different token or from another chain (e.g., Base, Ethereum Mainnet, Solana, etc.), we recommend using one of the available Fund Account options. Fun.xyz will automatically swap your token to USDC and bridge it to Arbitrum for you.

For more details, refer to the Fun.xyz documentation.


If you encounter any issues during the deposit process, please reach out directly to the Fun.xyz support team via Intercom. They’ll be best equipped to assist you.

Transfer Crypto
Pick your deposit asset: From the “Select token” dropdown, choose the cryptocurrency you want to convert into Arbitrum-USDC.

Choose your source network: Use the “Select chain” dropdown to select the EVM chain (or Solana) where your token currently resides.

Copy your unique deposit address: Click the “Copy address” icon (do not reuse the example shown here).

Send your tokens: In your wallet, transfer the chosen token on the selected chain to that copied address. Ensure the USD value of your transfer meets or exceeds the minimum deposit threshold. Remember that on-chain gas fees still apply on the source network.

Watch your balance update
Within a few minutes, your Arbitrum-USDC balance (top-right of the app) will reflect the dollar value of your deposit, minus any swap fee.


Opening a Trade
Select a Market
Select your desired market from the drop-down menu in the trade form


Fill Trade Information
Select Side (long, short), Order Type (market, limit, stop), Collateral Amount, and Leverage (1-200x, depending on the asset). Traders can also input Estimated Size (in units of the asset traded), backing out leverage or collateral


(Optional) Set Take Profit and Stop Loss
Optionally set Take Profit or Stop Loss conditions. Take profit orders at 10x (900%) gain are automatically set to reduce tail event risk for LPs. 
(Please note: maximum and mandatory TPs of 10x is enforced; over time the protocol may increase this threshold or eliminate it entirely should risk management analysis determine they no longer be necessary).


Fee breakdown
Optionally check fee breakdown by clicking into fee section and hovering over tooltips detailing your precise fee breakdown


Select Buy/Sell Button
Select buy for long (or sell, for shorts):


Confirm trade
Confirm trade conditions. Traders can optionally choose to bypass this confirmation step in the future by selecting "hide order confirmation"


(1-click trading disabled) Wallet Confirmation
Confirm order in the wallet extension. Users can bypass this step and proceed directly to order execution through 1-click trading or a smart account


Monitor your trades
That's it! Monitor your trades in real-time in the "Trades" tab beneath the asset chart.

Editing a Trade
Select the open trade to:

Share Trade (PnL Card)

Add/Remove Collateral

Edit Take Profit/Stop Loss


Share Trade
The Share Trade feature lets you share an image of your PnL card and a link to track your trade performance in real-time. You can easily share your trade on social media to showcase your performance.


Edit Trade form on Details Tab

Pnl card
Edit Trade Collateral
You can add or remove collateral (margin) from a position, similar to how an isolated-margin account works. These actions don’t affect your position size, incur no fees, and will adjust your liquidation price.


Add Collateral
Adding collateral to your position lowers your leverage, adjusts your liquidation price.


Add Collateral, Decrease Leverage
Remove Collateral
Removing collateral from your position increases your leverage, adjusts your liquidation price.


Remove Collateral, Increase Leverage 
Edit Take Profit
While your trade is open, you can update the take-profit (TP) as many times as you like without any extra costs. Here are the TP ranges for long and short positions:

Long: Market Price < TP < max TP

Short: max TP < TP < Market Price


Edit Stop Loss
Just like with TP, you can update your stop-loss (SL) as often as you like. Below are the SL ranges for long and short positions:

Long: Liquidation Price < SL < Market Price

Short: Market Price < SL < Liquidation Price

Closing a Trade
Identify Closing Trade
Identify the trade you'd like to close and click on "Close" button


(Optional) Partial Close
On Ostium, you can partly close your trade. Define Size to Close or Percentage > "Close" Button

The remaining size must be equal to or above the minimum trade size.


Fully Close Position
Set 100% in closing percentage > "Close" button


Portfolio Stats
That's it! See a summary of your remaining open positions as well as your historical (closed) positions under the Portfolio page:


Portfolio Overview

Position History

📁
Order Types
A comprehensive guide to Ostium's seven order types, their triggering mechanisms, and execution behaviors.

Overview
Ostium supports seven distinct order types designed to provide traders with execution experiences similar to traditional markets. These order types are categorized into two fundamental execution mechanisms:

Market Orders — Triggered by the mid-price and executed at the bid/ask price or Price-After-Impact

Limit Orders — Triggered by the mid-price selected by the user and executed at the bid/ask price or Price-After-Impact

Price-After-Impact
Some pairs might have Dynamic Spreads enabled, meaning that instead of using the bid or ask price, trades execute at the Price-After-Impact, which adjusts in real time based on short-term net buy and sell pressure—allowing zero-spread execution under balanced conditions and applying impact costs only when order flow becomes one-sided. Click here learn more.

Open Trade Orders
Ostium supports three types of orders for opening positions:

Open Market
Trigger: Most recent mid-price (immediate execution)

Execution: At bid/ask price or Price-After-Impact

Classification: Market order

Behavior: Order is triggered immediately after the request is received onchain

Rationale: This is a textbook market order, providing immediate execution at the current market conditions

Open Limit
Trigger: At bid/ask price or Price-After-Impact crossing user's limit price

Execution: At bid/ask price or Price-After-Impact that crossed the limit

Classification: Limit order

Behavior: Ensures execution only occurs when the trade can be filled at the limit price chosen by user or better

Rationale: The mid-price crossing the limit is insufficient; execution only occurs when the actual trade price reaches the limit, ensuring the user gets their desired price or better

Open Stop
Trigger: Mid-price crossing user's stop price

Execution: At bid/ask price or Price-After-Impact

Classification: Market order

Behavior: Functions as a market order once triggered

Rationale: Follows market conventions where traders expect stop orders to be triggered as market orders. Traders can use limit orders instead if they want to ensure execution at specific prices

Close Trade Orders
Ostium supports four types of orders for closing positions:

Close Market
Trigger: Most recent mid-price (immediate execution)

Execution: At bid/ask price or Price-After-Impact

Classification: Market order

Behavior: Equivalent to Open Market order

Rationale: Provides immediate position closure at current market conditions

Take-Profit (TP)
Trigger: At bid/ask price or Price-After-Impact crossing user's TP price

Execution: At bid/ask or Price-After-Impact

Classification: Limit Close order

Behavior: Equivalent to Limit Open order

Rationale: Ensures position closure at a higher price in the future

Stop-Loss (SL)
Trigger: Mid-price crossing the user's SL price

Execution: At bid/ask or Price-After-Impact

Classification: Market order

Behavior: Equivalent to Limit Open order

Rationale:  Ensures position closure at a lower price in the future

Liquidation
Trigger: Mid-price crossing the calculated liquidation price

Execution: At bid/ask or Price-After-Impact

Classification: Limit Close order

Behavior: Equivalent to Stop Loss order

Rationale: Ensures automatic position closure when margin conditions are breached. Uses limit-style execution to prevent unnecessary liquidations during transient volatility, while Ostium’s liquidation backstop mechanisms cover residual market risk.

Summary
Order Type
Classification
Trigger
Execution
Open Market

Market Open Order

Mid-price (immediate)

Bid/Ask or Price-After-Impact

Open Limit

Limit Open Order

Bid/ask price or Price-After-Impact crossing limit

Bid/ask price or Price-After-Impact

Open Stop

Market Open Order

Mid-price crossing stop

Bid/Ask or Price-After-Impact

Close Market

Market Close Order

Mid-price (immediate)

Bid/Ask or Price-After-Impact

Take-Profit

Limit Close Order

Bid/ask price or Price-After-Impact crossing TP

Bid/ask or Price-After-Impact impact

Stop-Loss

Limit Close Order

Mid-price crossing SL

Bid/Ask or Price-After-Impact

Liquidation

Limit Close Order

Mid-price crossing liquidation price

Bid/Ask or Price-After-Impact
📈
Stocks: Day Trading
Ostium introduces high-leverage day trading capabilities specifically tailored for MAG7 stocks. This feature allows traders to utilize up to 100x leverage within specific intraday time constraints, ensuring risk management and compliance with margin requirements.

Trading Conditions
Leverage and Margin Requirements
Day Trades: Stocks are eligible for leverage up to 100x.

Overnight Trades: Trades held overnight can not exceed the overnight max leverage — check the pair specific max_overnight_leverage below leverage bar,


Trade Timing
Day Trading Leverage (Leverage > overnight_leverage):

Opening: Enabled from 9:31 AM Eastern Time.

Closing: Trades with leverage above overnight_leverage at 3:45 PM Eastern Time are automatically closed.


Example of a day trade position
Overnight Trades (Leverage <= overnight_leverage):

Opening: Can be opened or adjusted any time during regular market hours (9:30 AM - 4:00 PM ET).

Leverage Cap: Trades intended to be held overnight must either:

Have a leverage below or equal to overnight_leverage.

Have collateral adjusted to meet overnight margin requirements.

All day trades using leverage greater than overnight_leverage will be forcefully closed 15 minutes before market close (3:45 PM ET) to mitigate overnight risk and comply with leverage policies.
💲
Fee Breakdown
Opening Fee
A one-time opening fee is charged when a position is opened, designed to cover the cost of initiating trades without charging again on close. This fee is a flat rate for traditional (non-crypto) assets—e.g., a 4 bps fee, equivalent to 2 bps open + 2 bps close on other platforms—kept simple and predictable. More details here.

There is a $0.10 upfront oracle fee for closing positions manually, which is entirely refunded after the trade is executed. Automated close orders (SL/TP) do not incur such fee.

Crypto Pairs

Fees vary based on leverage and open interest (OI) skew:

"Maker" fee applies if leverage <= 20× and the trade reduces the OI imbalance.

"Taker" fee applies if leverage > 20× or the trade increases the OI imbalance.

For mixed trades (partially balancing, partially new imbalance), maker fees apply to the balancing portion and taker fees to the imbalance-creating portion.

The total opening fee equals the sum of maker + taker charges.

Non-Crypto Pairs

Static Taker fee, offering a straightforward fee model without any OI or leverage adjustments.


### Fees per Asset Class



### Fees per Asset Class



### Fees per Asset Class


| Asset Class | Opening Fee | Closing Fee | Holding Cost (Overnight) |
| :--- | :--- | :--- | :--- |
| **Crypto (BTC, ETH)** | Maker: 3 bps / Taker: 10 bps | 0 | **Variable Funding Rate** (Crypto Only) |
| **RWAs (Forex, Stocks, Commodities)** | Taker: 3-5 bps (See Exceptions) | 0 | **Variable Rollover Fee** (RWAs Only) |

#### Exceptions*


| Pair Name | Opening Fee | Closing Fee |
| :--- | :--- | :--- |
| **USD/MXN** | Taker: 5 bps | 0 |
| **XAU/USD** | Taker: 3 bps | 0 |
| **CL/USD** | Taker: 10 bps | 0 |
| **HG/USD** | Taker: 15 bps | 0 |
| **XAG/USD** | Taker: 15 bps | 0 |
| **XPT/USD** | Taker: 20 bps | 0 |
| **XPD/USD** | Taker: 20 bps | 0 |

When the oracle fee is charged (and refunded or not)
Action
Charged
Refunded
Notes
Open market order

Yes

No

If the open fails (including due to slippage), collateral is returned but the oracle fee is consumed.

Open limit order (place)

Yes

No

Charged when placing the limit order.

Cancel limit order

—

No

Collateral is returned, but the fee paid at placement is not refunded.

Partial close

Yes

No

Charged per partial-close execution.

Remove collateral (reduce margin)

Yes

No

Charged per request.

Full close (100%)

Yes

Yes, if successful

Fee is charged upfront and refunded on a successful full close. If the close fails (e.g., slippage), the fee is not refunded.

Liquidation Fee
If a position is liquidated, the trader’s remaining collateral is seized and paid out as a negative pnl to the Vault. More details here.

Price Impact
Orders execute at the underlying bid or ask price based on the order’s side and type, unless the pair has Dynamic Spreads enabled—in which case execution occurs at the Price-After-Impact, a dynamically adjusted price that reflects real-time liquidity conditions and short-term order flow balance. Click here to learn more.

Funding Rate (Crypto Pairs)
Applied only to crypto pairs, the funding fee compensates for OI imbalances between long and short sides. It:

Incentivizes OI rebalancing

Minimizes delta exposure for the liquidity buffer

Operates as a zero-sum transfer between traders

Funding fees accrue continuously (compounding per block) and are realized upon position close. More details here.

The funding rate is displayed on the Net Rate (L/S) label. Hover over it to display a tooltip explaining the long/short funding rates.


Rollover Fee (Non-Crypto Pairs)
The rollover fee reflects underlying market carry costs. Applied to non-crypto assets (forex, commodities, indices, stocks). It:

Charges may be different on both sides

Compounds per block are realized when the position is closed

This fee covers the cost of carrying positions over time. More details here.

The rollover fee is displayed on the Net Rate (L/S) label. Hover over it to display a tooltip explaining the long/short rollover fees.
🧮
Dynamic spreads
Dynamic spreads are a per-pair execution mechanism that enable zero-spread trading under balanced conditions and apply cost only when short-term order flow becomes one-sided. By continuously tracking net buy and sell pressure and comparing it to a configured threshold, they allow most trades to execute at the mid-price while charging impact fees only to orders that deepen existing imbalances. This ensures pricing remains efficient, discourages momentum-driven flow, and aligns execution cost with real liquidity pressure rather than applying uniform spreads.

When Are They Used?
Dynamic spreads are applied only to:

Less-liquid pairs, or

Pairs with large OI caps (to simulate liquidity constraints).

They mirror underlying market costs and adjust by trade size. We track a short-window net flow (buys − sells) that decays back to 0.
If the net volume rises above a per-asset threshold, trades with the pressure pay impact, while trades against it execute at mid (0% impact)—incentivizing flow that reduces the imbalance.

On/Off Behavior
Dynamic Spreads: ON
Execution is either:

Mid (0%), if conditions are not met; or

Spread + Dynamic impact, when net flow > threshold and the order is same direction of net flow.

Dynamic Spreads: OFF
Execution uses oracle bid/ask:

Buy-equivalent orders (open long / close short) execute at ask.

Sell-equivalent orders (close long / open short) execute at bid.

Applicability Rules
If |finalImbalance| ≤ netVolThreshold → execute at mid (0%).

If |finalImbalance| > netVolThreshold → apply impact only to the portion above threshold and only to the side that increases the imbalance.

Example
Threshold = 1M, current buy pressure = 2M.
Sells up to 3M clear at mid, while buys pay impact.

Price Impact: Components & Formula
Dynamic spread = Spread from oracle + Dynamic price impact.

1) Spread from oracle
Live bid/ask from the oracle.

For applicable trades, half-spread is applied to the portion above threshold.

Intuition: same “base” cost as the underlying market.

2) Dynamic price impact
Scales with short-term net volume and trade size, with extra cost in one-sided markets and down-weighting for small trades.

Variables


Copy
excessOverThreshold = |finalImbalance| − netVolThreshold   (must be > 0)
thresholdTradeSize  = min(tradeSize, excessOverThreshold)
thresholdRatio      = thresholdTradeSize / excessOverThreshold
excessSquared       = excessOverThreshold²
Percent impact


Copy
priceImpactP = (spreadComponent + dynamicComponent) / tradeSize * 100
Components


Copy
spreadComponent  = (spread * thresholdTradeSize) / 2
dynamicComponent = (thresholdTradeSize * thresholdRatio) * (priceImpactK * excessSquared)
spread: current oracle spread (live quote).

priceImpactK: curvature factor (how fast cost grows with excess flow).

thresholdRatio: scales down the charge for small trades so small orders are minimally affected.

Execution Logic (Side Selection)
Buy pressure (finalImbalance > 0)

Buys (open long / close short): pay impact.

Sells (close long / open short): mid (0%).

Sell pressure (finalImbalance < 0)

Sells: pay impact.

Buys: mid (0%).

This pushes flow to offset the current imbalance.

Decaying
Net volume decays over time toward zero. The decay behaves similarly to a negative exponential, meaning it falls quickly at first and then tapers off. Until it drops below the per-asset threshold, impact can still apply to orders that increase the current net value. You can see the exact remaining decay time in the trading form under “Simulated spread”. This value reflects the pair’s configured decayRate and current net flow, and updates in real time.
Referrals
Ostium's referral program creates powerful flywheels through a win-win system that rewards both referrers and their networks through two key concepts: Bonuses and Boosts.

User Flow
Share your unique referral link with your network to start earning referral bonuses.

Track your progress toward higher tiers in the referral widget.

As your referrals generate trading volume, you'll climb through tiers, increasing both your bonus percentage and the boost percentage for your referees.

Both bonuses and boosts are forward-looking, applying only to new scores earned after reaching a new tier.

Referral Structure
Bonuses: As a referrer, you earn a percentage of the scores generated by traders you bring to Ostium. The more volume your referrals generate, the higher your tier climbs, unlocking larger bonus percentages. Fill out this form if you’ve hit >$25M in referred volume and would like to claim a custom referral code.

Tier
Referred Volume Threshold
Referrer Bonus
Real-World (Asset) Rewards
1

$0

10%

——

2

$1,000,000

12%

——

3

$10,000,000

15%

——

4

$25,000,000

19%

Custom referral code

5

$100,000,000

25%

Ostium Merch Package (MDGA hat, vest, stickers)

Boosts: When joining Ostium through a referral link, you receive enhancements to your personal trading scores. Your boost percentage is determined by your referrer's tier, creating an alignment of interests: the more volume they refer (including your own), the more you both earn. This disincentivizes self-referrals and rewards users for using real referrer’s codes.

Tier
Referred Volume Threshold
Referee Boost
1

$0

2%

2

$1,000,000

3%

3

$10,000,000

5%

4

$25,000,000

8%

5

$100,000,000

12%

Tier System: There are five referrer tiers, each unlocking progressively larger rewards. Your tier is determined by the all-time cumulative trading volume generated by your referrals.

Permanent Recognition: Once you reach a tier, it becomes a permanent recognition of your contribution to Ostium. As you climb tiers, your new bonus rate applies to all future scores earned by your referees.

Benefits of the Referral Program
Network Effects: This structure creates powerful network effects where everyone benefits from growth.

Aligned Incentives: Referrers are motivated to bring active traders who will generate volume, while referees benefit from having well-connected referrers.

Virtuous Cycle: As referrers expand their networks, both they and their referees earn more through increased bonuses and boosts.

Community Growth: Ostium benefits from organic, community-driven growth that comes from these aligned incentives.

Getting Started
For Referrers: Share your unique referral link with your network. You'll start at Tier 1 immediately and can track progress toward higher tiers in the referral widget.

For Referees: Join through a referral link to receive your boost, which will be applied automatically based on your referrer's current tier.
🏦
Overview
TL;DR
OLP price moves from two things: fees and trader PnL.
What hits OLP—and when—depends on the vault’s state:

Undercollateralized (UC, c-ratio < 100%) → OLP is direct counterparty to net trader PnL (more volatile, higher fee capture).

Overcollateralized (OC, c-ratio ≥ 100%) → the Buffer takes first PnL; OLP only accrues opening fees (more stable).

Epochs: Rollover & liquidation fees and trader PnL settle once per epoch (currently every 3 days). Opening fees accrue continuously (per trade open).

What affects OLP price?
Fees

Opening fees — 30% to OLP, continuous (each order open).

Rollover fees — 100% to OLP in UC, end-of-epoch.
(Applied on non-crypto pairs to keep positions open.)

Liquidation rewards — 100% to OLP in UC, end-of-epoch.

Trader PnL

UC: Net trader PnL (since prior epoch) flows to OLP at end-of-epoch (price can gap up or down).

OC: Net trader PnL accrues to the Buffer, not OLP.

Fees and Cadence by State
State
Accrues continuously (real-time)
Accrues at end-of-epoch
UC (c-ratio < 100%)

30% Opening fees → OLP

100% Liquidations → OLP
100% Rollover → OLP
± Trader PnL → OLP

OC (c-ratio ≥ 100%)

30% Opening fees → OLP

On-chain formulas (current contracts)
OLP Price
price = 1 + accRewardsPerToken - (accPnlPerTokenUsed > 0 ? accPnlPerTokenUsed : 0)

Collateralization Ratio (c-ratio)
c_ratio = (1 + accRewardsPerToken - accPnlPerTokenUsed) / (1 + accRewardsPerToken)

Accrual variables

accRewardsPerToken += (30% of opening fees) / OLP_supply (updates per order open — continuous)

accPnlPerToken += (traderPnL - liquidation - rollover) / OLP_supply (updates at end-of-epoch)

accPnlPerTokenUsed is the value of accPnlPerToken actually applied to OLP price per state logic above.

Interacting with the vault
Deposit → mint ERC-20 OLP at current price (any time).

Deposit with lock → mint LOLP (NFT) representing locked OLP.

Unlock (after lock ends) → burn LOLP, receive ERC-20 OLP.

Request withdraw → request window during the first 2 days of each epoch; redeem after the cool-off per withdrawal rules (see Withdrawals page).

Withdraw (redeem) → burn OLP for USDC once request matures.

For more information about deposit and withdraw.

Metrics to watch
Consult real-time metrics on Dune dashboard.

OLP Price — primary performance metric.

TVL — OLP price × outstanding OLP.

APR / historical fees — realized fee yield; forecasts help frame expected APY.

c-ratio — determines UC vs OC state.
Vault
📥
Deposit
Liquidity Providers deposit USDC into the Vault and receive OLP tokens in return, representing their deposit share of the vault.

Depositing
LPs can deposit USDC at any time into the Vault and receive the equivalent value in OLP tokens, representing a claim on the pool's assets and rewards. OLP tokens can be freely transferred or traded on prospective secondary markets. Liquidity pool tokens accrue rewards directly into the token value, rather than requiring a separate claiming module for rewards.

Prospective users may deposit through direct interaction with the protocol's smart contracts or through an existing user interface. The existing UI displays:

The current conversion ratio between USDC and OLP

The option to select an amount of USDC to deposit

The option to select a locking period

You will receive: The number of OLP tokens a user's given USDC deposit will convert to at the time of deposit

Lock boost: The boost in USDC <> OLP conversion on a user's deposits, given the user's locking length and vault collateralization. Non-locked deposits have a lock boost of 0.


Locking
LPs can optionally choose to lock their deposits from 7 days up to 365 days, boosting their rewards in the process through a discount on OLP price at mint. Locked deposits are represented through an NFT in the user's wallet and can be redeemed upon unlock for the corresponding number of OLP tokens (deposit + bonus).

The boost is influenced by both the locking period and the vault's collateralization. If the vault is undercollateralized (<100%) and the locking period is 365 days, the boost provides an additional 6% OLP. When the collateralization is between 100 and 120, the boost scales linearly. No boost is applied if collateralization is 120 or higher.

For instance, imagine this scenario where the maximum annualized boost is 6% and the Vault's collateralization is 110%:

Alice deposits 1,000 USDC when the OLP token value is 1 USDC, locking for 365 days

She receives an NFT representing her allocation of 1,030 OLP (3% boost)

Bob deposits 1,000 USDC with no lock to maintain flexibility to withdraw at anytime, but maintains his funds in the protocol for 365 days

He receives 1,000 OLP tokens (no boost)

After a year, baseline APY from trading + liquidation fees is 10%, which accrues directly to the OLP token

Alice unlocks and withdraws her OLP and receives 1,030 * 1.1 = 1,133 USDC

Bob withdraws his OLP and receives 1,000 * 1.1 = 1,100 USDC

This means Alice’s net APY is 13.3%, while Bob’s is 10%. Alice’s yield was 33% higher than that of Bob’s.

Users visiting the existing user interface will see the value "Lock Boost" vary as a function of the locking period selected. This value scales linearly to a year (365 days) according to the amount of time a user selects to lock their deposits.

Vault
📤
Withdraw
Withdrawing USDC requires LPs to submit a request, wait a variable number of epochs, and complete the withdrawal during the designated window

Before withdrawing their USDC for OLP, LPs must submit a request to withdraw (approvals are programmatic). This initiates a "cooling off" period to prevent potential front-running of withdrawal immediately before the realization of large outstanding trader gains that could negatively impact the value of the Vault under certain conditions.

While the LP request is pending, OLP tokens are locked inside the user's wallet, and that length depends on the collateralization ratio of the vault. Users must wait a variable number of epochs (between one and three) to withdraw their capital. The more undercollateralized the vault, the more epochs users must wait, up to a maximum of three 3-day epochs.

Withdraw Request
Unlocked deposits can request a withdrawal at any time, subject to a variable cooling-off period of between one and three 3-day epochs:

if collateralization > 120: 1 epoch (3 days)

if 110 < collateralization <= 120: 2 epochs (6 days)

if collateralization <= 110: 3 epochs (9 days)

Withdraw requests must be made within the first 48H of any epoch, and can be withdrawn at the start of the corresponding epoch. The length of the cooling-off period varies entirely programmatically, depending on the Vault collateralization ratio.

If interfacing directly with the user interface rather than smart contracts directly, depositors will see:


Withdraw Request Interface

Withdraw Request & Withdraw window
Requested window: "Open” for the first 48 hours of each epoch and “Closed” thereafter. Users can see these periods highlighted in the Withdraw Requests window (right-hand image).

Available: Displays the number of OLP tokens available for withdrawal.

You Will Receive: The number of USDC for which your selected OLP withdraw amount is redeemable for.

Withdrawal Window: The exact date and time at which a user's OLP will be able to redeem for USDC, based on the current request and cooling-off period length. 

You can view your withdrawal requests here:


Withdrawing
After a withdrawal request has been made, a user will see that pending request appear under the "Withdraw Requests" tab. A user will see both the epoch number at which the request was created as well as the epoch number at which the amount is redeemable. The button on the bottom part of the "Withdraw Requests" tab will become clickable when the required cooling-off period has elapsed. Clicking will initiate a request in a user's wallet to sign a transaction to redeem OLP for USDC.

Once the waiting period has passed, LPs can withdraw during the first 48h out of the 72h of the following epoch. If this window is missed, the withdrawal request is automatically canceled, and a new request must be submitted.

Users who wish to withdraw a specific amount of OLP—instead of their entire request—can do so using this modal:


Withdraw Example
In this scenario, the collateralization ratio stays above 120%. The liquidity provider 1 deposits collateral without locking any shares, then submits withdrawal requests during the first two days of epoch X. After waiting through to epoch X+1, LP1 redeems their shares within the first two days of that next epoch.


Withdraw window diagram
Unlocking
Users who lock their OLP tokens receive an NFT representing their locked OLP allocation (deposit + bonus). The OLP tokens are stored into the vault until unlocked by the depositor. He may do so, once the locking period has elapsed, by burning his NFT to receive his OLP including the bonus. Locked deposits must first be unlocked before they can be withdrawn. 

Depositors can do so through interactions with the smart contracts directly or via the existing user interface by navigating to the "Withdraw>Unlock" tab within the vault page. If the locked deposit is ready to be unlocked, an "unlock" button can be clicked, which triggers an approval request in a user's wallet. Once initiated, funds are immediately unlocked.


Unlock modal when deposits are not available to unlock

Locked deposits history
🏗️
Overview
In addition to the Trading Engine, Ostium coordinates the protocol with two other pieces of off-chain infrastructure: an Oracle and an Automated Keeper System.

As mentioned in the Ostium Trading Engine section, Off-Chain Services are one of Ostium's three pillars. Those include a pull oracle and automation services operated by partner networks to fetch asset prices and trigger automated orders (e.g., liquidations, limit orders).

Any high-speed perp DEX needs off-chain infrastructure to support it, custom-built in this case by the development company behind the Ostium Protocol to service the unique complexities of traditional asset markets (commodities, FX, indices and more). However, in the spirit of disintermediation and maximal decentralization, Ostium ensures minimal operational involvement through partner network operation.

Infrastructure Partners
Ostium relies on complex external systems requiring near-perfect uptime and substantial redundancy. Partnerships with two core networks facilitate this:

Oracle: Stork nodes for Ostium's in-house RWA feeds, Chainlink for crypto feeds

Automated Keeper System: Gelato

The following items represent the up-stream interactions of this infrastructure before interacting with Ostium's smart contracts:

Data Providers: multiple exchanges offer real-time price feeds, ensuring that traders on our platform always have access to the latest market prices for every listed trading pair, delivering accuracy and reliability in every trade;

Stork: Oracle price services, developed by Ostium Labs and operated by partners, optimizing decentralization by distributing responsibilities while maintaining secure and reliable price feeds;

Gelato: Automation services monitor onchain price requests and respond by providing the requested price report onchain. Additionally, Gelato automates the conditional orders for SL, TP, Liquidation and Limit;

Ostium Protocol: Our smart contracts ensure that all open and close orders are executed using the latest price, guaranteeing up-to-date accuracy in every trade.
🔮
Price Oracle
Ostium has two price feed sources:

In-house built Real World Asset feeds, with node and aggregator infrastructure operated by Stork Network

Chainlink Data Streams for crypto feeds.

Real World Asset Oracle: Ostium x Stork
Ostium uses a pull-based RWA oracle system architected in-house from the ground up for the unique complexities of Real World Assets. 

The existence of out-of-market hours, future contract rolls, price gaps at market open, and more for RWAs meant secure, trust minimized, scalable price feeds – in particular for long-tail assets – could only be achieved through a custom oracle solution.  

Data partnerships and sourcing, market hours data, and asset-specific node price feed aggregation logic are built by the development company behind the Ostium Protocol. 

A majority of node infrastructure is then managed and operated by Stork & their decentralized network of nodes.

Unlike cryptocurrencies which trade continuously, real-world assets (RWAs) such as commodities and forex pairs operate on defined weekly trading schedules. You can access these schedules through the API & SDK documentation section or by clicking the colored dot in the top-left corner of the Trading View chart, adjacent to the asset name. 


Although orders cannot be executed during market closures, you may still place Limit and Stop orders when markets are closed. These orders will automatically execute when markets reopen and the specified price conditions are met. Note that Market orders cannot be placed during non-trading hours.

Supplementing the standard weekly schedule, feeds include holiday session data that specifies dates when markets are closed for trading.

Crypto Oracle: Chainlink Data Streams
Ostium uses Chainlink Data Streams for its crypto feeds. Chainlink's reliability and track record of security are paramount to ensuring secure feeds for high-volatility crypto assets.

Pull vs. Push Oracles
Because of the costs involved in writing prices onchain for high-throughput (1sec price updates across dozens of assets) applications, prices in a pull-based system are only written onchain when explicitly required for trade execution. 

To ensure appropriate pricing, market open/close data and bid/ask prices (order book depth) are passed directly into the price report's metadata, and consumed programmatically by Ostium's smart contracts to eliminate human intervention in spread setting and market hour adaptations.

See Stork documentation for more details.

Further details on our unique in-house oracle architecture coming soon.
💻
Automations
Triggering automated orders requires constant monitoring of open position parameters and underlying asset price.

Gelato Functions
Gelato functions are an Automation Keeper System that both listens to price requests emitted onchain and monitors existing open trades for conditions necessary to trigger automated orders (liquidations, stop loss, take profit, limit orders).

High-leverage trading requires both a low-latency Oracle and an Automation Keeper System to ensure stellar UX and secure trading.

Gelato functions are programmed to trigger the following actions:

Limit Orders

Stop Limit Orders

Take Profits

Stop Losses

Liquidations

Price Request

 See Gelato functions documentation for more details.

Gelato Dedicated Message Forwarder Contracts
The Gelato Message Forwarder is a dedicated contract responsible for executing take profit (TP), stop loss (SL), liquidations (LIQ), and limit orders. It also responds to price requests from the trading contracts by calling the appropriate callbacks, finally triggering the automated withdrawals and further requests. This contract is the only address authorized by our trading and callback contracts to perform these actions. It is maintained by Gelato and outside of our direct control.

Testnet (Arbitrum Sepolia): 0xad42C5dA19B8D3f8C20847cB5A1A2DEb502B5D46

Mainnet (Arbitrum): 0x6297ce1A61C2C8a72BfB0DE957F6B1cF0413141e

# API & SDK

A programmatic set of tools for interacting with Ostium's smart contract, without a User Interface.

Ostium Labs offers an SDK built in Python (v3.10) that allows for reading of the platform's state: a list of trading pairs, rolling fees, and open interest caps for each. It also allows for placing of new Orders (Market, Limit and Stop), reading their state, such as open PnL and fees paid, as well as editing them and deleting them. It also allows for reading the entire history of orders. All of this can be done in an entirely programatic way by using python as the programing language.

Ostium also provides a REST endpoint that serves the purpose of exposing platform metrics and state in an easy manner for anyone to read.

Reading latest prices for all feeds:


Copy
curl  -X 'GET' 'https://metadata-backend.ostium.io/PricePublish/latest-prices' 
 -H 'Content-Type: application/json'  | jq
This is useful when placing an order on the platform, allowing a user to see the latest price before placing a trade.

Reading latest price for specific feed:


Copy
curl  -X 'GET' 'https://metadata-backend.ostium.io/PricePublish/latest-price?asset=EURUSD' 
 -H 'Content-Type: application/json'  | jq
This is useful when placing an order on the platform, allowing a user to see the latest price before placing a trade.

Reading the trading hours for RWA assets:


Copy
curl "https://metadata-backend.ostium.io/trading-hours/asset-schedule?asset=EURUSD" | jq
This endpoint returns a response showing the trading pair trading schedule and the current trading status, in a human readable format, e.g:


Copy
{
  "timezone": "America/New_York",
  "openingHours": [
    "Mo-Fr 04:00-17:00,18:00-20:00"
  ],
  "nextPublicHoliday": "2025-04-18",
  "isOpenNow": false
}
Reading liquidity providers' exposure: 


Copy
curl -X POST https://metadata-backend.ostium.io/vault/lp-exposure  -H 
"Content-Type: application/json" -d 
'{"address": "0x605920C7A289af4891C824602ad0E3449F8676B9"}'  | jq
If you have deposited liquidity to the vault, you can use the above REST end-point by supplying your depositing address to retrieve insights into your exposure to different assets based on the current imbalance state of the platform.

Dune Analytics
Below is the Dune analytics dashboard showing the platform's main metrics:

Logo
Ostium Stats
Dune
Python SDK
Ostium's PyPi module is located here. The codebase for the SDK is publicly available here.

Installing the SDK

Copy
pip install ostium-python-sdk
If you wish to contribute code or report of any issue, please contact us via Github repository page.

The SDK works both on mainnet (Arbitrum One) and on testnet (Arbitrum Sepolia). 

In order to instantiate the SDK you merely need a RPC URL for one of the above networks you wish to interact with. You can obtain an RPC freely from Alchemy; consult the README for more information.

In order to place trades you need to instantiate the SDK with a private key or to supply a private key to relevant methods. Consult the README for more information and basic related security issues.

To place trades on testnet, you must obtain testnet USDC, which you can do from our faucet. The SDK has a special set of actions that enable this. 

To start performing any write operation (e.g. interact with the platform on testnet or mainnet using the instantiated private key), you must have some native token for gas. For Arbitrum Sepolia gas, you may use Alchemy's Arbitrum Sepolia Faucet.
🧱
Builder Codes
Builder Fees provide a permissionless referral system that enables third-party integrators to earn revenue from trades they facilitate through the Ostium protocol. Any address can act as a builder without prior approval or registration.

How It Works
Builder fees are optional parameters included when opening trades that allow integrators to specify:

builder - The fee recipient address

builderFee - The fee percentage (scaled by 1e6)

Key Characteristics
Charged at trade opening only - Fees are deducted from the collateral when the trade is opened

Maximum fee cap - Builder fees are capped at 0.5% (50 basis points) to protect users

Atomic transfer - Fees are transferred atomically when the trade opens, with no accrual, claiming, or withdrawal step required

Permissionless - Any address can act as a builder without prior approval or registration

Required Parameters - Builder parameters must be provided but can be set to zero address (0x0) and zero fee if no builder fee is needed

Using Builder Fees with the Python SDK
Basic Example with Builder Fee

Copy
import asyncio
from ostium_python_sdk import OstiumSDK
from ostium_python_sdk.config import NetworkConfig

async def main():
    # Initialize SDK
    config = NetworkConfig.testnet()
    sdk = OstiumSDK(config, private_key, rpc_url, verbose=True)

    # Get current price
    latest_price, _, _ = await sdk.price.get_price("BTC", "USD")

    # Define trade parameters with builder fee
    trade_params = {
        'collateral': 300,
        'leverage': 50,
        'asset_type': 0,                    # BTC-USD
        'direction': True,                  # Long
        'order_type': 'MARKET',
        'builder_address': '0x_YOUR_EVM_ADDRESS',
        'builder_fee': 0.1                  # 0.1%
    }

    # Execute trade
    trade_result = sdk.ostium.perform_trade(trade_params, at_price=latest_price)

    print(f"Order ID: {trade_result['order_id']}")
    print(f"Transaction: {trade_result['receipt']['transactionHash'].hex()}")

if __name__ == "__main__":
    asyncio.run(main())
Trade Without Builder Fee
If you don't specify builder parameters, the SDK automatically uses default values (zero address and zero fee):


Copy
trade_params = {
    'collateral': 100,
    'leverage': 50,
    'asset_type': 0,
    'direction': True,
    'order_type': 'MARKET'
    # No builder_address or builder_fee specified
}

trade_result = sdk.ostium.perform_trade(trade_params, at_price=latest_price)
Direct Contract Interaction
Contract Interface
The openTrade function accepts a BuilderFee struct:


Copy
struct BuilderFee {
    address builder;      // Fee recipient address
    uint32 builderFee;    // Fee percentage (scaled by 1e6)
}
Web3.py Example

Copy
from web3 import Web3
from eth_account import Account

# Initialize Web3
w3 = Web3(Web3.HTTPProvider(rpc_url))
account = Account.from_key(private_key)

# Contract setup
trading_contract = w3.eth.contract(
    address=trading_contract_address,
    abi=trading_abi
)

# Prepare trade struct
trade = {
    'collateral': 100000000,        # 100 USDC (scaled by 1e6)
    'openPrice': int(50000 * 1e18), # 50,000 USD (scaled by 1e18)
    'tp': 0,                         # Take profit (0 = none)
    'sl': 0,                         # Stop loss (0 = none)
    'trader': account.address,
    'leverage': 5000,                # 50x leverage (scaled by 1e2)
    'pairIndex': 0,                  # BTC-USD
    'index': 0,
    'buy': True                      # Long position
}

# Prepare builder fee struct
builder_fee = {
    'builder': '0x_YOUR_EVM_ADDRESS',
    'builderFee': 10000              # 0.1% (0.1 * 1e6 / 100)
}

# Slippage parameter
slippage = 200  # 2% (scaled by 1e2)

# Order type (0 = MARKET, 1 = LIMIT, 2 = STOP)
order_type = 0

# Build and send transaction
tx = trading_contract.functions.openTrade(
    trade,
    builder_fee,
    order_type,
    slippage
).build_transaction({
    'from': account.address,
    'nonce': w3.eth.get_transaction_count(account.address)
})

# Sign and send
signed_tx = w3.eth.account.sign_transaction(tx, private_key)
tx_hash = w3.eth.send_raw_transaction(signed_tx.raw_transaction)
receipt = w3.eth.wait_for_transaction_receipt(tx_hash)

print(f"Transaction hash: {tx_hash.hex()}")
Without Builder Fee (Direct Contract Call)
To open a trade without builder fees, pass the zero address with zero fee:


Copy
# Builder fee struct with no fee
builder_fee = {
    'builder': '0x0000000000000000000000000000000000000000',
    'builderFee': 0
}

tx = trading_contract.functions.openTrade(
    trade,
    builder_fee,
    order_type,
    slippage
).build_transaction({
    'from': account.address,
    'nonce': w3.eth.get_transaction_count(account.address)
})
🔐
Smart Contract Audits
Smart contract security is critical.

The integrity of our code is paramount. We've conducted comprehensive audits to identify potential vulnerabilities, carried out by industry experts.

Mainnet: Smart Contracts Addresses
Name
Contract Address
proxyAdminAddress

0x083F97BabF33D4abC03151B5DEc98170761f4025

registryAddress

0x799a139aE56e11F0476aCE2f6118CfcAed9608d2

vaultAddress

0x20D419a8e12C45f88fDA7c5760bb6923Cee27F98

lockedDepositNftAddress

0xb4f1123BE58f5d69E1cf565ED8756C7fcf31c8D3

tradingStorageAddress

0xccd5891083a8acd2074690f65d3024e7d13d66e7

pairInfosAddress

0x3890243a8fc091c626ed26c087a028b46bc9d66c

pairsStorageAddress

0x260E349F643f12797fDc6f8c9d3df211D5577823

tradingAddress

0x6D0bA1f9996DBD8885827e1b2e8f6593e7702411

tradingCallbacksAddress

0x7720fC8c8680bF4a1Af99d44c6c265a74e9742a9

openPnlFeedAddress

0xE607aC9FF58697c5978AfA1Fc1C5C437a6D1858c

tradesUpKeepAddress

0x959Da1452238F71F17f7DA5dbA2e9c04FEf57324

priceRouterAddress

0x4B0C3c77D398912491f192d265b237C8d4441AD7

priceUpKeepAddress

0x52B2a78E12b09B66C6c8ce291D653D40bAb77f0c

privatePriceUpKeepAddress

0xB71ec9eBD8145daCaCF6724363143cb5667A3d36

verifierAddress

0xcCF233920e8cc9415ecF503b992881d69b6c47Ad

Testnet: Smart contract addresses
Registry
0xf86cff7679BA3E99d21255d774088E25FE0ec34a
ProxyAdmin

0xaB5583ebf187b926e48DeB9e9bb13418255c665C

TimeLockOwner

0xbc7B65D3Aa1C38B39AC63f131D5245C51b83acbc

LockedDepositNft

0xfFAd1f402030000C93152D38E384C202DD233445

Vault

0x2fbf52c8769c5da05afee7853b12775461cD04d2

Trading

0x2A9B9c988393f46a2537B0ff11E98c2C15a95afe

TradingStorage

0x0b9F5243B29938668c9Cfbd7557A389EC7Ef88b8

PairInfos

0xEF5D3fC8A4651B32D2DAB967E1D91a67eCfa953E

PairsStorage

0x81e252CCF6BB99202220FDc0c5788bBd9e2473D0

TradingCallbacks

0x83DC7c5dDeAD58f47230b70e6EF6bc44064BD814

OpenPnlFeed

0x27db8B73eC5cbaa17B4e7D3D3F07EBDb2eE3e154

PriceRouter

0x30DA14a620c9724C1Bb5d1f04049a29e2413d3aA

PriceUpKeep

0x297775475E875025F58789dD46A9E2dcFCB0a1e1

PrivatePriceUpKeep

0x5d3Af2Ab23a5F38c548151F507F6dded9979B328

Verifier

0x52C8c22BF47657C172e5D7a7FB2C1156916BAc46

TradesUpKeep

0x9404A01D0546907e0bDCD0545146cB9781416E4c

MockUsdc

0xe73B11Fb1e3eeEe8AF2a23079A4410Fe1B370548

Gelato forwarder / PairInfosManager

0xad42c5da19b8d3f8c20847cb5a1a2deb502b5d46

Zellic
We conducted a first audit with Zellic. Report below.

1MB
Ostium - Zellic Audit Report (1).pdf
PDF

Download
Open
ThreeSigma
We conducted a second audit with ThreeSigma. Report below.

7MB
OstiumAudit.pdf
PDF

Download
Open
Pashov
2MB
Ostium-security-review_2025-01-21.pdf
PDF

Download
Open
689KB
Ostium-security-review_2025-04-06.pdf
PDF

Download
💰
Economic Audit
Economic security is critical.

In addition to Smart Contract audits, we conducted extensive mechanism design research, parameter testing, and a full economic audit with DeFi risk management firm Chaos Labs.

Risk Research
Our research on the Imbalance Score with Chaos Labs helped build a framework for measuring cumulative pool delta risk for use in risk monitoring and parameter adjustment (e.g., OI caps).

Economic Audit: Chaos Labs
We are in the process of conducting an economic audit with Chaos, which will be shared in the weeks leading up to trading launch.

Previous
Smart Contract Audits
Next
Terms of Use
Last Updated: September 25, 2025

Introduction

These Terms of Use provide the terms and conditions under which you, whether personally or on behalf of an entity (“you” or “your”), are permitted to use, interact with or otherwise access the tools and services available via ostium.com (the “Site”), app.ostium.com (the “App”), the bot available via Telegram @ostiumbot (the “Bot”), the mobile application (the "Mobile App") and any third-party tools available via either the Site, the App or the Bot (the “Tools” and together with the Site, the App, the Bot, any other website, application programming interface (“API”), code repository or other attendant tooling, information, services or technology, the “Services”).  Certain of these Services are provided by Ostium Foundation (“Foundation”).  Certain of the Services were developed by a separate entity, Ostium Labs Co,. (the “Company” and with Foundation, “we”, “us” or “our”).  The Company is a developer of software, and a service provider to such software. Neither the Foundation nor the Company operates a cryptoasset or derivatives exchange platform or offer trade execution or clearing services and, therefore, neither has control concerning your transactions using the Services or the Protocol or the Oracles (both as defined below).

These Terms of Use, together with any documents and additional terms or policies that are appended hereto or that expressly incorporate these Terms of Use by reference as well as the Privacy Policy on the Site (collectively, the “Terms”), constitute a binding agreement between you and us.  The term “user” as used in these Terms refers to someone who accesses or in any way uses or views the Services.

By accessing any Services, you agree to these Terms as governing your use of the Services. These Terms apply to use of the Tools and Services, regardless of where or how they are accessed (including outside of or other than via the Site), and regardless of which device is used for access.

NOTICE: PLEASE REVIEW THE TERMS CAREFULLY.  BY ACCESSING, INTERACTING WITH OR USING ANY OF THE SERVICES, YOU AGREE THAT YOU ARE ABLE TO ENTER INTO A BINDING AGREEMENT AND, AS SUCH, HAVE READ, UNDERSTOOD, AND AGREE TO BE BOUND BY THE TERMS, INCLUDING THE BINDING ARBITRATION AGREEMENT AND CLASS ACTION WAIVER BELOW (SEE SECTION 10).  IF YOU DO NOT AGREE TO BE BOUND BY EVERY PROVISION OF THE TERMS, YOU ARE NOT AUTHORIZED TO VIEW, INTERACT WITH, ACCESS OR USE ANY OF THE SERVICES.

USE OF THE APP OR BOT FOR TRADING IS NOT PERMITTED BY PERSONS OR ENTITIES WHO RESIDE IN, ARE LOCATED IN, ARE INCORPORATED IN, HAVE A REGISTERED OFFICE IN, OR HAVE THEIR PRINCIPAL PLACE OF BUSINESS IN CERTAIN JURISDICTIONS, INCLUDING THE UNITED STATES OF AMERICA, OR ANY OTHER RESTRICTED TERRITORY AS DEFINED BELOW (ANY SUCH PERSON OR ENTITY FROM THESE JURISDICTIONS, A “RESTRICTED PERSON”).  ADDITIONALLY, USE OF THE APP OR BOT FOR TRADING IS NOT PERMITTED BY PERSONS OR ENTITIES (I) ON BEHALF OF ANY RESTRICTED PERSON(S) OR (II) DIRECTED, COORDINATED OR CONTROLLED BY ANY RESTRICTED PERSON (ANY SUCH PERSON OR ENTITY ALSO SHALL BE CONSIDERED A RESTRICTED PERSON).

 

THERE ARE NO EXCEPTIONS; THEREFORE, IF YOU ARE A RESTRICTED PERSON, THEN DO NOT ATTEMPT TO USE THE APP, BOT OR ANY OTHER PART OF THE SERVICES TO TRADE.  USE OF A VIRTUAL PRIVATE NETWORK (“VPN”) OR ANY SIMILAR TOOL TO ATTEMPT TO OR TO CIRCUMVENT THE RESTRICTIONS SET FORTH HEREIN IS STRICTLY PROHIBITED.

The Services and Tools

a.              Introduction and Acknowledgement

The Services, including the Site, the App, the Mobile App and the Bot, provide information, resources, and tools relating to a set of open-source, self-executing smart contracts on the Arbitrum blockchain, an Ethereum layer-2 blockchain, that enables transparent and noncustodial synthetic trading price exposure to a variety of assets (the “Protocol”).  We do not own or control the Protocol and cannot intervene, assist or otherwise be involved in any way with your use of the Protocol or your transactions thereon.  More information about the Protocol is available in Section 3 (“Related Technology”) below.

All Services, including the Site, the App, the Mobile App, and the Bot, are interfaces — some of which only provide information relating to the Protocol and some of which allow you to connect your self-hosted Wallet (“Wallet”) in a non-custodial manner.

You acknowledge and agree that when using any of our Services:

●      We are not involved in providing or transmitting any information to any protocol (including the Protocol), blockchain network, oracle or any third party service, and we cannot do so at any time or in any manner.

●      We do not — and cannot — take possession, custody or control of your cryptoassets at any time. You are in sole control of your Wallet — and the cryptoassets and transactions therewith — at all times.

●      We have no access to your Wallet. We cannot control, provide guarantees for, or access your Wallet or its private keys. You are solely responsible for its security. 

Please be vigilant when interacting with any immutable blockchain technology.

b.              Descriptions

This Site provides information and resources about the fundamentals of the “Protocol.

The App is a website displaying a user interface that allows users of the Services to interact with the Protocol.  To use the App, you must use a self-hosted or self-custody smart contract wallet (“Wallet”) (see also Section 7 on Third Party Services), which allows you to access public blockchains and interact with them. You should consult the terms of service provided by your Wallet provider to understand your rights and responsibilities as they relate to your Wallet.   This also means that we are unable to assist with transactions: please be vigilant in interacting with any immutable blockchain technology.  Further, we do not own or control the Protocol (as discussed in Section 3 below), the underlying software through which blockchain networks are formed or the Protocol is deployed. In general, the software underlying blockchain networks, including Arbitrum, is open source, such that anyone can use, copy, modify, and distribute it.

The Bot is a software program available via the social networking application known as Telegram, which assists you in accessing the Protocol from Telegram (without use of the App or any other user interface or tool).  Via the Bot, you are able to view various markets, manage your own positions (in a fully self-custodial manner) or place trades (also fully self-custodial).

The Mobile App is a downloadable software application for mobile devices that provides a user interface to interact with the Protocol. To use the Mobile App, like for the App, you must use a self-hosted or self-custody smart contract Wallet to connect, which allows you to view various markets, manage your positions, and place trades in a fully self-custodial manner.

Even when the Site, App, Mobile App, Bot or any other Service appears to be dynamic (e.g., updating or providing new displays when you – on your own accord – provide certain information), at no time are we taking action directed by you or on your behalf.

By using the App or the Bot, you acknowledge and agree that all use thereof, and any interaction with the Protocol through the App, Bot or any other Service, is entirely at your own risk.

You acknowledge that the Services may not be available without interruption or for any particular duration, and we shall not be responsible for any losses, damages, costs, expenses, lost opportunities or other harm suffered by you in connection with any interruption or termination of the Services.  YOU SHOULD READ AND REVIEW THE LIMITATION OF LIABILITY (SECTION 9(d)) WHICH ADDRESSES THIS MORE FULLY.

Related Technology

The Protocol is an independent, decentralized, open-source, software-based protocol. For the avoidance of doubt, the Protocol is not part of the Site and is not part of the Services made available by Ostium under these Terms. We have no ability to monitor or control any use of the Protocol by you or any third party, and are not involved in the execution of any transactions on the Protocol, and expressly disclaim any liability for losses or damages arising from or relating to interaction with, or actions taken on, the Protocol through the App, the Mobile App, the Bot or otherwise.  We make no representations or warranties about the functionality of the Protocol, and expressly disclaim any liability relating to any malfunction or failure of the Protocol or any regulatory actions or legal uncertainties affecting the availability or use of the Protocol.  We do not control or operate any version of the Protocol on Arbitrum, or any other blockchain network. 

To support the Protocol, there are also various smart contracts that provide real world pricing information and other data relating to assets traded on the Protocol (each, an “Oracle”).  Certain third parties — separate and apart from us — provide certain of these Oracles, along with the data and information provided thereby; provided, however, that we also support such Oracles with, among other things, market hours data and may host nodes for such Oracles.  The pricing information provided on any Service relating to the Protocol does not represent an offer, a solicitation of an offer, or any advice regarding, or recommendation to enter into, a transaction with us or on the Protocol.

All interactions on the Protocol are undertaken at your own risk, and we are not and shall not be liable to you or to any third party for any loss or damage arising from or connected to your or any third party’s use of the Protocol.  In addition, we are not liable for any interruption in service for any Oracle providing information — via non-custodial, permissionless smart contracts — and all interactions with the Protocol based on information from the Oracles are undertaken at your own risk. Notwithstanding anything to the contrary set forth herein, the terms of Sections 8 through 10 of these Terms apply to any claims arising out of your interaction with or inability to interact with the Protocol. THE PROTOCOL AND THE ORACLES ARE AVAILABLE “AS IS” AND “WITH ALL FAULTS” AND YOU ACCESS, INTERACT WITH, AND/OR BUILD ON THE PROTOCOL OR THE ORACLES AT YOUR OWN RISK.

Modifications

We reserve the right, in our sole discretion, to modify the Terms at any time or from time to time.  The modified Terms will be posted on the Site and will provide the last updated date at the top. Any modified Terms will become effective upon posting. By continuing to access, use or otherwise interact with any of the Services and Tools after the effective date of any modification to the Terms, you are providing your explicit agreement to be bound by the Terms as modified. If you do not agree to be bound by any updated Terms, you are prohibited from using, accessing, or otherwise interacting with the Services or the Tools.  It is your responsibility to check the Site for modifications to the Terms.

We also reserve the right, in our sole discretion, to modify the Services at any time and from time to time, with or without notice to you.  We may also eliminate or terminate any Tool or Service in full or in part, at our sole discretion, with or without notice, including deleting or otherwise materially modifying information, access points, APIs or other information.

Your Representations & Responsibilities

a.              Your Representations

Of Age and Legal Authority.  The Services and Tools are intended only for users who are 18 years of age or older and by using, accessing or interacting with the Services, you represent and warrant that you meet this requirement. If you are entering into or accepting these Terms on behalf of a legal entity, you represent and warrant that you have the right, authority and capacity to bind such entity and its affiliates to these Terms.  If you do not meet these requirements, you are prohibited from accessing, using or otherwise interacting with any of the Services at any time.

Sanctions.  You represent and warrant that you are not, and for the duration of time you use the Services will not be, (i) the subject of economic or trade sanctions administered or enforced by any governmental authority or otherwise designated on any list of prohibited or restricted parties; (ii) in contravention of any laws and regulations pertaining to anti-money laundering or terrorist financing; (iii) included on the List of Specially Designated Nationals and Blocked Persons maintained by the US Treasury Department’s Office of Foreign Assets Control (OFAC) or on any list pursuant to European Union (EU) and/or United Kingdom (UK) regulations; or (iv) operationally based on domiciled in a country or territory in which sanctions imposed by the United Nations (whether through the Security Council or otherwise), OFAC, the EU and/or the UK apply, or otherwise pursuant to sanctions imposed by the U.N., OFAC, EU or the UK.  If at any point the above is no longer true, then you must immediately cease using the Services.

Restricted Jurisdictions.  You acknowledge and agree that you are not permitted to access, use or trade using any of the Services if you are residing in, a citizen of, organized in or located in the following jurisdictions (collectively, the “Restricted Jurisdictions”): a jurisdiction or territory that is the subject of comprehensive country-wide, territory-wide, or regional economic sanctions by the United States, including but not limited to Iran, Syria, Cuba, North Korea, and the Crimea, Dontesk and Luhansk regions of Ukraine; and the United States.

 

Wallet Configuration.  You represent and warrant that you – and only you – are responsible for properly configuring, as applicable, and using the Site, the App, the Bot and for taking appropriate action to secure your data, including without limitation, financial or token information and private keys.  With respect to your Wallet (which will be provided by a third party and not us), you are solely responsible for familiarizing yourself with it and its safety and security features, including any private keys and passwords associated therewith.  We will not and cannot access your private key, password, or any cryptoassets held within your Wallet nor can it reverse any transactions you initiate with your Wallet (or otherwise). We cannot be responsible or liable in any way for how you use your Wallet.

 

No VPN To Circumvent or Attempt to Circumvent.  You do not, and will not, use VPN software or any other privacy or anonymization tools or techniques to circumvent, or attempt to circumvent, any restrictions that apply to the Site, any other Interface, or the Features.

Sophistication for the Services. You acknowledge that you (A) are responsible for properly configuring and using the Services and for taking appropriate action to secure your data or the data of any third party for which you’re responsible when doing so, (B) have the technical and financial know-how, experience and sophistication to properly use, access and interact with the Services, (C) understand the inherent risks of blockchain technology, cryptoassets/tokens and smart contracts, among other related technologies, and (D) are facile, adept and able to use and configure the sophisticated hardware and software required for use, access and interaction with the Services. 

One-Click Trading. You acknowledge that one-click trading is an optional feature you voluntarily enable; enabling this feature involves delegating signature authority and setting allowances, creating exposure to smart contract vulnerabilities and unauthorized transactions; this feature bypasses individual transaction confirmations and may result in rapid, unintended trades or losses; and you voluntarily assume all risks associated with one-click trading and hereby release Ostium from any related claims, damages, or liabilities arising from your use of this feature.

Sophistication Regarding Blockchain Technology.  You further acknowledge that (I) blockchains and their attendant technologies involved in using any Services are novel, technologically complex, and involve inherent risk, (II) protocol upgrades and other technological mechanisms may contain bugs or security vulnerabilities that may result in loss of functionality and ultimately of funds, and (III) the Services involve technological innovations such that the results of usage of or interaction with them depend on factors beyond our control, including but not limited to network health, congestion, latency, incentives, user configuration settings, operation of third party software or hardware, wallet or account compatibility, protocol upgrades or forks, the activities of searchers, block builders and others.  You should also familiarize yourself with the risks associated with transacting on blockchain networks, including but not limited to smart contract vulnerabilities, front end vulnerabilities, hacks, phishing attacks, social engineering attacks, cryptoasset volatility and transaction irreversibility.  You understand that like any other software, the App, the Bot, and the Services could be at risk of third-party malware, hacks or cybersecurity breaches. You agree that it is your responsibility to monitor your assets and Wallet regularly and confirm their proper use and deployment consistent with your intentions. Ostium does not and cannot guarantee the security, performance, or reliability of the Protocol, or any associated blockchain networks, protocols or tools.  As part of your knowledge relating to the use of blockchain technology, you acknowledge and agree that you are solely responsible for any fees relating to transactions on any blockchain as it relates to the Protocol, including any transaction (or “gas”) fees relating to any blockchain.

Applicable Law.  Your access to the App, Bot or any other Service is not (i) prohibited by and does not otherwise violate or assist you to violate any domestic or foreign law, rule, statute, regulation, by-law, order, protocol, code, decree, or another directive, requirement, or guideline, published or in force that applies to or is otherwise intended to govern or regulate any person, property, transaction, activity, event or other matter, including any rule, order, judgment, directive or other requirement or guideline issued by any domestic or foreign federal, provincial or state, municipal, local or other governmental, regulatory, judicial or administrative authority having jurisdiction over us, you, the Services, or as otherwise duly enacted, enforceable by law, the common law or equity (collectively, “Applicable Laws”); or (ii) contribute to or facilitate any illegal activity.  You represent and warrant that you will comply with all Applicable Laws, and you will not use the Site, any other Interface, or the Features if the laws of your country, or any Applicable Law, prohibit you from doing so.  ​​

 

Financial Risks.  Use of the Services may carry financial risk. You acknowledge and understand that blockchain-based applications such as the Protocol, and the blockchains on which they are built, are inherently risky and highly experimental by their nature and could result in the loss of the full amount supplied. Transactions entered into in connection with the Protocol are irreversible, final and there are no refunds. You acknowledge and agree that you will access and use the Services at your own risk. The risk of loss in transacting in cryptoassets can be substantial. Additionally, trading with leverage magnifies your gains and losses, so small price changes in the underlying asset can result in large losses or gainsYou should, therefore, carefully consider whether such transactions are suitable for you in light of your circumstances and financial resources. Further, such risks and adverse outcomes may be exacerbated when leverage and/or derivative products are used and we may, at any time and in our sole discretion, elect to suspend or terminate our support of the Protocol.  BY USING THE APP, MOBILE APP OR BOT TO TRADE, YOU CAN LOSE UP TO THE ENTIRE AMOUNT OF THE CRYPTOASSETS INVOLVED IN ANY TRADE AND POTENTIALLY MORE THAN SUCH AMOUNT, IN THE EVENT THAT YOU ARE USING LEVERAGE.

b.              Your Responsibilities

You are responsible for all activities that occur with respect to your use of the Services, regardless of whether the activities are authorized by you or undertaken by you, your employees, your agents or a third party.

You are solely responsible for configuring and using the Services and otherwise taking appropriate action to secure, protect, and backup your data and any other data for which you are responsible, as applicable in a manner that will provide appropriate security and protection.

You agree to access, use or otherwise interact with the Services only in an authorized and appropriate manner and in accordance with these Terms and with all applicable laws.

To that end, you are solely responsible for determining whether any taxes or similar governmental assessments may apply to any activity you undertake in connection with your use of the Services, and it is solely your responsibility to report and remit the relevant payments to the appropriate authorities, including but not limited to all federal, state, local, sales, use, value added, excise, or other taxes, fees, or duties arising out of your use of the Services.

You agree that you will not:

●      violate any applicable laws or regulations through your access to or use of the Services;

●      violate the Terms;

●      spam any API or otherwise make excessive API requests;

●      exploit the Services for any unauthorized purpose;

●      harvest or otherwise collect information from the Services for any unauthorized purpose;

●      use the Services in a way that could — on its own — disable, damage or impair them or otherwise interfere with the Services in any way;

●      sublicense, sell, or otherwise distribute the Services, or any portion thereof;

●      use any data mining tools, robots, crawlers, or similar data gathering and extraction tools to scrape or otherwise remove data from the Services for improper purposes;

●      use any manual process to monitor or copy any of the material on the Tooling Site or that is included in the Services or for any unauthorized purpose without our prior written consent;

●      introduce any viruses, trojan horses, worms, logic bombs, or other material which is malicious or technologically harmful to the Services;

●      attempt to gain unauthorized access to, interfere with, damage, or disrupt any parts of the Services;

●      abuse the Services in a fraudulent manner, including by providing false or misleading simulations or other information; or

●      attack the Services via a denial-of-service attack or a distributed denial-of-service attack or otherwise attempt to interfere with the proper working of the Services.

You acknowledge and agree that (i) we have the right to investigate violations of these Terms or conduct that affects the Services; (ii) in the event that you use a Service in a prohibited manner or for any other reason, in our sole discretion, we may investigate or take any other action we deem necessary, including but not limited to bringing legal action against you if your use or access of the Services results in harm or damage to us, to rectify the prohibited conduct or any consequences resulting therefrom; and (iii) we may consult and cooperate with law enforcement where and when appropriate and/or necessary. 

We are not obligated to monitor access to or use of the Services, although we reserve the right to do so in our sole discretion. We reserve the right, but are not obligated, to terminate, suspend, remove or disable access to any Services, at any time and without notice, including, but not limited to, if we, in our sole discretion, consider it objectionable or in violation of these Terms. You acknowledge and agree that we may do so.

We also reserve the right to terminate your access to the Services at any time, for any or for no reason, with or without notice to you.

Intellectual Property Rights

a.              Ownership & License

The Services and their entire contents, features, and functionality, other than third-party content, are owned by us, its licensors, or other providers of such material and are protected by United States and international copyright, trademark, patent, trade secret, and other intellectual property or proprietary rights laws.

Subject to these Terms, we hereby grant you a personal/single, limited, revocable, non-exclusive, non-sublicensable, non-transferable license to use, copy, and distribute in connection with your use of the Services.  This license is solely intended to allow you to access, use or otherwise interact with the Services.

You acknowledge and agree that you do not receive any other rights to the Services other than those specified in the Terms. Certain Services may be provided to you under a separate license.  Third party features or applications integrated into the Services may be subject to other or additional intellectual property licenses and thus, you must review any terms relevant to those third party features or applications to determine the relevant licenses applicable thereto.  You agree you will not violate the terms of any such separate license.

b.              Reciprocal License

By using the Services,  you grant us a limited, non-exclusive, sublicensable, worldwide royalty free license to use, copy, modify and display any content or Feedback (as defined below) you provide to us or that you post on or through any of the Services solely for our business purposes, including but not limited to the purpose of providing the Services for so long as is necessary to do so.

c.              Ostium Trademarks

Ostium’s name, and all trademarks, logos, taglines, service names, designs, and slogans on the Services are trademarks of Ostium or its affiliates or licensors. You must not use such marks without our prior written permission.

All other trademarks not owned by us that appear on this Site are the property of their respective owners, who may or may not be affiliated with, connected to, or sponsored by us.

d.              Your Feedback

You may provide feedback to us or otherwise submit questions and inquiries through some of the Interfaces (“Feedback”).  We welcome Feedback relating to improvements or updates to the Interfaces or Features, or inquiries about the same.  We will try to review your Feedback but are not obligated to do so nor are we obligated to release any modifications or improvements you submit to us based on your Feedback.

You acknowledge and agree that we will own all right, title, and interest in and to all Feedback you submit. You represent and warrant that (i) you and your licensors own all right, title, and interest in and to your Feedback; and (ii) you will not violate any intellectual property or other rights of third parties in providing Feedback to us.

Third Party Information or Services

The Services may be integrated with or otherwise give access to applications, services, sites, tools, technology, data, operations, features or resources that are provided or otherwise made available by third parties, including but not limited to Oracles, wallet infrastructure partners, on-ramp providers (“Third Party Services”). 

If the Services contain links to, or are otherwise integrated with, such Third Party Services, they are provided for your convenience only. We have no control over those sites or resources and accept no responsibility for them or for any loss or damage that may arise from your use of them.  If you decide to access a Third Party Service integrated with or linked to any Service, you do so entirely at your own risk and subject to the terms and conditions of use for such websites. Please review any applicable terms, policies or agreements of Third Party Services prior to engaging with them. We reserve the right to withdraw linking permission without notice.

Your access and use of Third Party Services may be subject to additional terms and conditions, privacy policies, or other agreements with those third parties, which we do not control and otherwise may have no relationship with. We have no control over and are not responsible for such Third Party Services, including the accuracy, availability, reliability, verification or completeness of information or content shared by or available through Third Party Services, or the privacy practices of such services.

Your use of Third Party Services is directly between you and that third party, and you acknowledge and agree that we are not responsible or liable, directly or indirectly, for any damage or loss caused or alleged to be caused by or in connection with your use of or reliance on any Third Party Service.

For the avoidance of doubt, you agree that you will have no recourse against us for any losses due to your use of these Third-Party Services. Such losses may include, but are not limited to, those arising from or relating to: (a) incorrect information, including any displayed token values or transaction details; (b) failures of blockchain networks, including forks, congestion, or malicious attacks; (c) corrupted cryptocurrency wallet files or wallet incompatibilities; (d) unauthorized access to wallets or accounts, including losses caused by compromised private keys; (e) errors or inaccuracies in the protocol or its underlying software; (f) failures of, or actions by, third-party systems, services, or applications you rely on to use and interact with the Protocol; (g) slippage or market inefficiencies when executing trades.

The Services may allow you to link your Wallet with an account you hold on a Third-Party Service (each, a “Third-Party Account”) if permitted under the applicable terms and conditions that govern your use of each Third-Party Account. You represent that you are entitled to disclose or provide access any applicable Third-Party Account information as it relates to the Protocol (including, but not limited to, for use for the purposes described herein) without breach by you of any of the terms and conditions that govern your use of the applicable Third-Party Account and without any expectation of fees or making us subject to any usage limitations imposed by such third-party service providers.

By granting Ostium access to any Third-Party Account, you understand that Ostium may access, make available and store (if applicable) any information, data, text, software, alternative  social media profiles and other personally identifiable information, and/or other materials that you have provided to and stored in your Third-Party Account (“Linked Account Content”) so that it is available on and through the Service.

YOUR RELATIONSHIP WITH THE THIRD-PARTY SERVICE PROVIDERS ASSOCIATED WITH YOUR THIRD-PARTY ACCOUNTS IS GOVERNED SOLELY BY YOUR AGREEMENT(S) WITH SUCH THIRD-PARTY SERVICE PROVIDERS, AND OSTIUM DISCLAIMS ANY LIABILITY FOR PERSONALLY IDENTIFIABLE INFORMATION THAT MAY BE PROVIDED TO IT BY SUCH THIRD-PARTY SERVICE PROVIDERS IN VIOLATION OF THE PRIVACY SETTINGS THAT YOU HAVE SET IN SUCH THIRD-PARTY ACCOUNTS. Ostium makes no effort to review any Linked Account Content for any purpose, including but not limited to, for accuracy, legality or noninfringement, and Ostium is not responsible for any Linked Account Content.

YOU ACKNOWLEDGE AND AGREE THAT OSTIUM PARTIES ARE NOT LIABLE, AND YOU AGREE NOT TO SEEK OR HOLD OSTIUM PARTIES LIABLE, FOR THE CONDUCT OF THIRD PARTIES, INCLUDING OPERATORS OF EXTERNAL SITES AND SUPPORTED PROTOCOLS, AND THAT THE RISK OF INJURY FROM SUCH THIRD PARTIES RESTS ENTIRELY WITH YOU. OSTIUM SHALL BE UNDER NO OBLIGATION TO INQUIRE INTO AND SHALL NOT BE LIABLE FOR ANY DAMAGES, OTHER LIABILITIES OR HARM TO ANY PERSON OR ENTITY RELATING TO ANY LOSSES, DELAYS, FAILURES, ERRORS, INTERRUPTIONS OR LOSS OF DATA OCCURRING DIRECTLY OR INDIRECTLY BY REASON OF CIRCUMSTANCES BEYOND OSTIUM CONTROL, INCLUDING WITHOUT LIMITATION THROUGH THE DEPLOYMENT OF USER ASSETS TO ANY SUPPORTED PROTOCOL IN CONNECTION WITH THE SERVICES AND ANY USER ASSET INFORMATION.

Indemnification

a.              General

You agree to defend, indemnify and hold harmless us and our licensors, and each of their respective employees, officers, directors, agents and representatives (collectively, the “Ostium Parties”) from and against all liability for monetary damages, contractual claims of any nature, economic loss (including direct, incidental or consequential damages), loss of income or profits, fines, penalties, exemplary or punitive damages, and any other injury, damage, or harm, including reasonable attorney’s fees (collectively, “Damages”) that relate in any way to any demand, claim, regulatory action, proceeding or lawsuit, regardless of the cause or alleged cause, whether the allegations are groundless, fraudulent, false or lack merit and regardless of the theory of recovery (“Claims” and each, a “Claim”) arising out of or relating to: (i) your access to or use of the Services; (ii) violation or breach of the Terms or violation of applicable law by you, your customers, users, employees, agents and other associated persons; (iii) a dispute between you and any third party; (iv) your alleged or actual infringement or misappropriation of any third party’s intellectual property or other rights; and (v) your Feedback. In the event we receive a third party subpoena or other compulsory legal order or process associated with Claims described in (i) through (v) above, then, in addition to the indemnification set forth above, you will reimburse us for the time, effort and expenditures we expended responding to such matters at our then-current hourly rates as well as our reasonable attorneys’ fees.

b.              Release

TO THE MAXIMUM EXTENT PERMISSIBLE BY APPLICABLE LAW, YOU HEREBY RELEASE THE OSTIUM PARTIES FROM ANY AND ALL LIABILITY, CLAIMS, DEMANDS, ACTIONS, AND CAUSES OF ACTION, WHATSOEVER, ARISING OUT OF OR RELATED TO ANY LOSS WHICH MAY BE SUSTAINED BY YOU WHILE USING, ARISING OUT OF, OR IN CONNECTION WITH THE USE OF THE SERVICES, INCLUDING ANY DIMINUTION OF VALUE TO OR LOSS OR THEFT OF ANY USER ASSETS. TO THE MAXIMUM EXTENT PERMISSIBLE BY APPLICABLE LAW, THIS RELEASE IS BINDING UPON YOUR RELATIVES, SPOUSE, HEIRS, NEXT OF KIN, EXECUTORS, ADMINISTRATORS, BENEFICIARIES, PARTNERS, AND ANY OTHER AFFILIATES OR INTERESTED PARTIES.

To the maximum extent permissible by applicable law, you waive and relinquish any and all rights and benefits otherwise conferred by any statutory or non-statutory law of any jurisdiction that would purport to limit the scope of a release or waiver, including any all rights and benefits which you have or may have under California Civil Code Section 1542 or any similar law or code in your jurisdiction, which states in substance “A GENERAL RELEASE DOES NOT EXTEND TO CLAIMS THAT THE CREDITOR OR RELEASING PARTY DOES NOT KNOW OR SUSPECT TO EXIST IN HIS OR HER FAVOR AT THE TIME OF EXECUTING THE RELEASE AND THAT, IF KNOWN BY HIM OR HER, WOULD HAVE MATERIALLY AFFECTED HIS OR HER SETTLEMENT WITH THE DEBTOR OR RELEASED PARTY.” You acknowledge that the releases in these Terms of Use are intended to be as broad and inclusive as permitted by law, and as a complete and continuous release and waiver of liability for any and all use of the Services.

c.              Process

If you are obligated to indemnify us, then you agree that we will have the right in our sole discretion, to control any action or proceeding and to determine whether we wish to settle and if so, on what terms, and you agree to fully cooperate with us in the defense or settlement of such Claim.

Disclaimers and Limitations of Liability

a.              Services

By accessing the Services, you hereby acknowledge and agree that we cannot and do not guarantee the functionality, security or availability of the Services.  The technologies on which the Services rely may be subject to sudden changes and we cannot and do not guarantee that your access to or use of the Services will be uninterrupted or error free.  You assume all risks related thereto.  We make no claims that the Services or any of its content is accessible or appropriate in your country.

You acknowledge that although we are constantly improving mechanisms and security as it relates to the Services, that certain security breaches might result in loss or corruption of data and that the Ostium Parties shall not be liable to you or any other users for any damages caused by such breaches or corruption of data.

The Ostium Parties are not responsible for unauthorized access to the Services, including any access that occurred as a result of fraud, phishing or criminal activity perpetrated against you by third parties.

The Ostium Parties shall not be liable or responsible to you, nor be deemed to have defaulted or breached these Terms, for any failure or delay in the performance of the Services when and to what extent such failure or delay is caused by or results from acts or circumstances beyond our reasonable control and/or from the hardware used in the Services, including, without limitation, acts of God, cyberattack or ransomware, flood, fire, earthquake, explosion, governmental actions, war, invasion or hostilities (whether war is declared or not), terrorist threats or acts, riot or other civil unrest, national emergency revolution, insurrection, epidemic, pandemic, lockouts, strikes or other labor disputes (whether or not relating to our workforce), or restraints or delays affecting carriers or inability or delay in obtaining supplies of adequate or suitable materials, telecommunications or third party service provider breakdown, interruption or unavailability, electrical disruptions or power outages.

You further acknowledge and agree that you bear all risk of loss associated with your use of the Services, and the Ostium Parties shall have no liability whatsoever for fluctuations in the value of cryptocurrency, transaction, or any bundle of transactions.

b.              Other Disclaimers

Nothing contained in the Services or any other content on the Site or otherwise constitutes a solicitation, recommendation, endorsement, or offer by Ostium to buy or sell any cryptoasset or other financial instruments.

Services can be accessed from countries around the world and may contain references to Services that are not available in your country. These references do not imply that Ostium intends to offer such Services in your country. Ostium makes no representations that Services are appropriate or available for use in other locations. Anyone accessing the Services does so of their own volition and is responsible for compliance with applicable law.

OSTIUM IS NOT AN EXCHANGE, TRUST COMPANY, LICENSED BROKER, DEALER, BROKER-DEALER, INVESTMENT ADVISOR, INVESTMENT MANAGER, OR ADVISER. NEITHER OSTIUM NOR OUR SERVICES GIVE, OFFER, OR RENDER INVESTMENT, TAX, OR LEGAL ADVICE. OSTIUM PROVIDES SOFTWARE THAT ALLOWS YOU TO MANAGE YOUR WALLETS AND OTHERWISE WRITE TRANSACTIONS THAT MAY BE EXECUTED ON THIRD-PARTY BLOCKCHAINS AND OTHER THIRD-PARTY SERVICES. BEFORE MAKING FINANCIAL OR INVESTMENT DECISIONS, WE RECOMMEND THAT YOU CONTACT AN INVESTMENT ADVISOR, OR TAX OR LEGAL PROFESSIONAL.

OSTIUM IS NOT AN INVESTMENT OR FINANCIAL ADVISOR. OSTIUM SHALL NOT BE RESPONSIBLE FOR INVESTMENT AND OTHER FINANCIAL DECISIONS, OR DAMAGES, OR OTHER LOSSES RESULTING FROM USE OF THE SERVICES OR ANY WALLET. OSTIUM SHALL NOT BE CONSIDERED AN “EXPERT” UNDER THE APPLICABLE FINANCIAL LAWS OR REGULATIONS IN YOUR JURISDICTION. WE DO NOT WARRANT THAT THE SERVICES COMPLIES WITH THE REQUIREMENTS OF ANY APPLICABLE LEGAL OR REGULATORY AUTHORITY.

c.              No Representations or Warranties

THE SERVICES ARE PROVIDED “AS IS,” EXCEPT TO THE EXTENT PROHIBITED BY LAW, OR TO THE EXTENT ANY STATUTORY RIGHTS APPLY THAT CANNOT BE EXCLUDED, LIMITED OR WAIVED, NEITHER WE NOR ANY OTHER OSTIUM PARTY MAKES ANY REPRESENTATION OR WARRANTIES OF ANY KIND, WHETHER EXPRESS, IMPLIED, STATUTORY OR OTHERWISE REGARDING THE SERVICES, AND THE OSTIUM PARTIES EXPRESSLY DISCLAIM ALL WARRANTIES, INCLUDING ANY IMPLIED OR EXPRESS WARRANTIES (i) OF MERCHANTABILITY, SATISFACTORY QUALITY, FITNESS FOR A PARTICULAR PURPOSE, NON-INFRINGEMENT, OR QUIET ENJOYMENT; (ii) ARISING OUT OF ANY COURSE OF DEALING OR USAGE OR TRADE; (iii) THAT THE SERVICES WILL BE ACCURATE, UNINTERRUPTED, ERROR FREE OR FREE OF HARMFUL COMPONENTS; AND (iv) THAT ANY CONTENT OR FEEDBACK WILL BE SECURE OR NOT OTHERWISE LOST OR ALTERED.

d.              Limitations of Liability

THE OSTIUM PARTIES WILL NOT BE LIABLE TO YOU FOR ANY INDIRECT, INCIDENTAL, SPECIAL, CONSEQUENTIAL, OR EXEMPLARY DAMAGES (INCLUDING DAMAGES FOR LOSS OF PROFITS, REVENUES, CUSTOMERS OR USERS, OPPORTUNITIES, GOODWILL, USE, DATA, CONTENT OR OTHER ASSETS), EVEN IF ANY OF THE OSTIUM PARTIES HAVE BEEN ADVISED OF THE POSSIBILITY OF SUCH DAMAGES. FURTHER, NONE OF THE OSTIUM PARTIES WILL BE RESPONSIBLE FOR ANY COMPENSATION, REIMBURSEMENT, OR DAMAGES ARISING IN CONNECTION WITH (i) YOUR INABILITY TO USE, OR ANY DELAY IN THE USE OF, THE SERVICES, INCLUDING AS A RESULT OF ANY (A) TERMINATION OF THE TERMS OR YOUR USE OF OR ACCESS TO THE SERVICES, (B) OUR SUSPENSION OR DISCONTINUATION OF ANY OF THE SERVICES, OR (C) ANY UNANTICIPATED OR UNSCHEDULED DOWNTIME OF ALL OR A PORTION OF THE SERVICES FOR ANY REASON; (ii) COST OF PROCUREMENT OF SUBSTITUTE SERVICES; (iii) INVESTMENTS, EXPENDITURES, OR COMMITEMENTS BY YOU IN CONNECTION WITH THE TERMS OR YOUR USE OF OR ACCESS TO THE SERVICES; (iv) UNAUTHORIZED ACCESS TO, ALTERATION OF, OR THE DELETION, DESTRUCTION, DAMAGE, LOSS OR FAILURE TO STORE ANY OF YOUR DATA; OR (v) CHANGE IN VALUE OF ANY CRYPTOASSET. IN ANY CASE, THE OSTIUM PARTIES’ AGGREGATE LIABILITY UNDER THESE TERMS WILL NOT EXCEED $100. THE LIMITATIONS IN THIS SECTION APPLY ONLY TO THE MAXIMUM EXTENT PERMITTED BY APPLICABLE LAW.

Governing Law, Dispute Resolution & Class Action Waiver

a.              Governing Law

These Terms, and your use of, access to or interaction with the Services, are governed by the laws of the Cayman Islands, without regard to conflict of laws rules. The exclusive jurisdiction for all Claims will be the courts located in the Cayman Islands, and you acknowledge and agree that any Claims are subject to the jurisdiction of such courts, and waive any objection to the laying of such venue.

b.              Dispute Resolution

Prior to commencing any legal proceeding of any kind against us, including an arbitration, you and we agree that we will attempt to resolve any Claim by engaging in good faith negotiations.  Such negotiation requires that the aggrieved party provide written notice to the other party specifying the nature and details of the dispute (the “Initial Notice”). The party receiving the Initial Notice shall have 20 days to respond, and within 45 days after the Initial Notice was sent, the parties shall meet and confer in good faith to try and resolve the Claim. If the parties are unable to do so within 90 days of the Initial Notice, the parties may agree to mediate their dispute or either party may submit to arbitration according to these Terms.

c.              Mandatory Arbitration

Any Claim arising out of or relating to these Terms or the Services, or the breach, termination, enforcement, interpretation or validity of the Terms, including the determination of the scope or applicability of this agreement to arbitrate, will be determined by arbitration in Delaware before a single arbitrator.  This Section will not preclude parties from seeking provision remedies in aid of arbitration from a court of appropriate jurisdiction.

Any arbitration will be conducted by JAMS pursuant to its rules then in effect, except as modified by these Terms. Disputes involving claims and counterclaims under $250,000, not inclusive of attorneys’ fees and interest, shall be subject to JAMS’s most current version of the Streamlined Arbitration Rules. All other claims shall be subject to JAMS’s most current version of the Comprehensive Arbitration Rules and Procedures (collectively, the “JAMS Rules”).

YOU UNDERSTAND THAT BY AGREEING TO THE TERMS, THE PARTIES ARE EACH WAIVING THE RIGHT TO TRIAL BY JURY OR TO PARTICIPATE IN A CLASS ACTION OR CLASS ARBITRATION.

d.              Class Action Waiver

Any arbitration under the Terms shall take place on an individual basis – class arbitrations and class actions are not permitted.

To the fullest extent permitted by applicable law, you agree that any proceedings to resolve any Claim will be brought and conducted only in your individual capacity and not as a party (plaintiff or otherwise) or member of any class (or purported class), consolidated proceeding, multi-plaintiff proceeding or representative action or proceeding.

Any arbitration will not be permitted to be consolidated or aggregated with any other arbitration and the arbitrator will not have any authority to do so, and will not have the authority to make an award to any person or entity not a part of the individual arbitration in which you are a party. You further agree that any arbitrator may not preside over any form of class action involving you and us.

General Terms

a.              No Relationship

Nothing in the Terms shall be construed to create any relationship between you and us other than as defined herein.  Neither you nor we are an agent of each other under these Terms or otherwise, and you shall have no right to hold yourself out as in any way having a relationship with us other than as someone using, accessing or otherwise interfacing with the Services.

b.              Assignments

You agree you are not permitted to assign or otherwise transfer any of your rights and obligations under the Terms, but Ostium may assign or transfer the Terms, in whole or in part, without restriction. Any assignment or transfer by you in violation of this Section will be void. Subject to the foregoing, the Terms will be binding upon, and inure to the benefit of, the parties and their respective permitted successors and assigns.

c.              Entire Agreement

The Terms, including any policies that expressly or impliedly incorporate the Terms by reference, constitute the entire agreement between you and us regarding the subject matter herein. The Terms supersede all prior or contemporaneous representations, understandings, agreements, or communications between you and us, if any, whether written or verbal, regarding the subject matter of the Terms.

d.              No Waiver

The failure by us to enforce any provision of the Terms will not constitute a present or future waiver of such provision nor limit our right to enforce such provision at a later time. All waivers by us must be in writing to be effective.

e.              Severability

If any portion of the Terms are held to be unenforceable or invalid, the remainder of the Terms will continue in full force and effect. Any invalid or unenforceable portions will be interpreted to effectuate the intent of the original portion. If such construction is not possible, the invalid or unenforceable portion will be severed from the Terms, but the rest of the Terms will remain in full force and effect.

f.             Notice

Any notices or other communications provided by us under these Terms will be given: (i) via email; or (ii) by posting to the Services. For notices made by email, the date of receipt will be deemed the date on which such notice is transmitted.

The communications between you and Ostium may take place via electronic means, whether you visit Services, or whether Ostium posts notices on Services or communicates with you via e-mail. You consent to receive communications from Ostium in an electronic form; and agree that all terms and conditions, agreements, notices, disclosures, and other communications that Ostium provides to you electronically satisfy any legal requirement that such communications would satisfy if it were to be in writing.

g.              Remedies

Any right or remedy of ours set forth in these Terms is in addition to, and not in lieu of, any other right or remedy whether described in these Terms, under Applicable Law, at law, or in equity. The failure or delay by Ostium in exercising or enforcing any right, power, or privilege under these Terms shall not operate as a waiver thereof.

h.             Contact Us

If you have any questions about these Terms or the Services, you may contact us at team@ostium.io.

Privacy Policy
Last Updated: September 25, 2025

This Privacy Policy (the “Policy”) explains how Ostium Foundation (“Foundation”) and Ostium Labs Co. (the “Company” and with Foundation, “we”, “us” or “our”), may collect, use, process, and disclose information in connection with the tools and services available via ostium.com (the “Site”), app.ostium.com (the “App”), the mobile application (the "Mobile App"), the bot available via Telegram @ostiumbot (the “Bot” and together with the Site, the App, any other website, application programming interface (“API”), code repository or other attendant tooling, information, services or technology, the “Services”) that we host. 

Your use of the Services is subject to this Policy, and the Terms of Service available on Site.  

This Policy does not apply to any products, services, websites, or content offered or provided by third parties and we are not responsible in any way for those third party offerings; please review any separate privacy policies or terms made available by those third parties.

We may update this Policy from time to time.  If we make any changes, we will change the Last Updated date above.  Any modifications to this Policy will be effective upon our posting of the updated Policy.  In all cases, your continued use of the Services following the posting of any updated Policy indicates your acceptance of the updated Policy.

Data We Collect

We may collect certain personal information when you use, access or otherwise interact with the Services, including:

●      Internet Protocol (“IP”) addresses and other location information

●      Publicly available blockchain data, including time stamps and number of packets sent

●      Blockchain account information or wallet addresses, including signer and auth pubkeys as well as transaction signatures

●      Device user agent, client library version

●      Analytics about your login session, including but not limited to device and/or browser type, geolocation, access activity, and referring domain

●      Any information you voluntarily provide to us or third parties with whom we are partnered, including but not limited to email addresses or other social sign-in information

●      Any information about you provided to us by third parties with whom we work (including contractors, service providers and analytics providers)

All or any of this information may be combined with other information we collect or that you provide.  We may also obtain information about you through our analysis of blockchain information.

We may integrate technologies operated or controlled by other parties into parts of the Services. Please note that when you interact with these other parties, those parties may independently collect information about you and solicit information from you. You can learn more about how those parties collect and use your data by consulting their privacy policies and other terms.

Note that you are responsible for all of your use of or access to the Services, including the security of your blockchain network addresses, cryptocurrency wallets, and their cryptographic keys.

Use of Information

We use your information for various business and administrative purposes, such as:

●      Provide, maintain, support and improve the Services, communicate with you about and respond to inquiries regarding the Services and respond to your feedback about the Services;

●      Detect, investigate and prevent fraudulent, abusive or harmful activities, including detecting potential security incidents;

●      Analyze usage trends to permit access to the Services;

●      Ensure internal quality control and safety;

●      Take certain actions that you have asked us to and provided consent for us to take;

●      Enforce this Policy, the Terms and/or other policies or terms;

●      Comply with any legal or regulation obligations, including in the event we have a legal obligation to collect, use or retain information about you or comply with legal requests from government authorities or in private suits

You agree and acknowledge that we may use information that does not identify you (including information that has been aggregated or de-identified) for any purpose except as prohibited by applicable law.

We may use personal information for other purposes that are clearly disclosed to you at the time you provide personal information or with your consent.

We may use personal information to create de-identified and/or aggregated information, such as demographic information, information about the device from which you access the Services, or other analyses we create.

Sharing Information

We may share or disclose the data we collect, including your personal information:

●      To  third parties as needed for the provision of the Services, including those third-party service providers and vendors that support the Services for functions such as IT support, hosting, and related services

●      Via APIs and/or software development kits (“SDKs”) as part of the functionality of the Services 

●      When we believe providing such information is necessary to comply with law, and other agreements with you, or protect the rights, property, or security of Ostium, our agents and employees or users, including sharing information with other organizations for fraud prevention and detection purposes

●      With business partners if we are involved in a merger, acquisition, financing, reorganization, bankruptcy, receivership, purchase or sale of assets, or transition of service to another provider

We do not sell  your information or other data about the Services for marketing purposes.

Location of Information

Please be aware that data and information collected via the Services may be processed, stored, and used in the United States as well as any other jurisdiction in the world. Data protection laws in the United States may be different from those of your country of residence. Your use of the Services or provision of any information therefore constitutes your consent to the transfer to and from, processing, usage, sharing, and storage of information about you in the United States and other jurisdictions as set out in this Policy.

Note that the data protection laws that apply to you in your jurisdiction may be different from the laws that govern your data as collected, stored, processed and transferred as part of your use of or access to the Services.

Retention of Information

We store the data and information we collect as described in this Policy for different periods of time — in some instances, only for a matter of days and in others for as long as you use the Services, or as necessary to fulfill the purpose(s) for which it was collected, provide the Services, resolve disputes, establish legal defenses, conduct audits, pursue legitimate business purposes, enforce our agreements, and comply with applicable laws. 

To determine the appropriate retention period for personal information, we may consider applicable legal requirements, the amount, nature, and sensitivity of the personal information, certain risk factors, the purposes for which we process your personal information, and whether we can achieve those purposes through other means.

Access, Deletion, Choice

If you need to update or delete certain information about you or your interactions with the Services, you can contact us for assistance at privacy@ostium.io.

You may have choices about the collection and use of information about you.  You can choose not to provide certain information, but then you might not be able to use the Services.

If you do not want to receive messages from us about the Services or other matters related to the Company and its technology, please adjust your communication preferences.

In accordance with applicable law, you may have the right to:

●      Confirm whether we are processing your personal information;

●      Access and port your personal information, including: (i) obtaining access to or a copy of your personal information; and (ii) receiving an electronic copy of personal information that you have provided to us, or asking us to send that information to another company in a structured, commonly used, and machine readable format (also known as the “right of data portability”);

●      Request:

○      Correction of your personal information where it is inaccurate or incomplete;

○      Deletion of your personal information;

○      To opt-out of certain processing activities, including, as applicable, if we process your personal information for “targeted advertising” (as “targeted advertising” is defined by applicable privacy laws), if we “sell” your personal information (as “sell” is defined by applicable privacy laws), or if we engage in “profiling” in furtherance of certain “decisions that produce legal or similarly significant effects” concerning you (as such terms are defined by applicable privacy laws);

○      Restriction of or object to our processing of your personal information;

●      Withdraw your consent to our processing of your personal information. Please note that your withdrawal will only take effect for future processing, and will not affect the lawfulness of processing before the withdrawal; and

●      Appeal any decision to decline to process your request.

For additional information related to choices on data privacy in certain jurisdictions, please see Section 9 below.

If you would like to exercise any of these rights, please contact us as set forth in “Contact Us” below.  We will process such requests in accordance with applicable laws.

Children’s Information

The Services are intended for general users who are 18 years of age or older, and are in no way directed at children.  We do not knowingly collect personal information from children.  If you believe such information has been collected in error, please email privacy@ostium.io to notify us of this.

Notices

If you have any questions about this Policy, please contact us at privacy@ostium.io..

If you interact with the Services on behalf of or through your organization, then your information may also be subject to your organization’s privacy practices and you should direct privacy inquiries to your organization.

Additional Information for Certain Jurisdictions

California

If you are a California resident, you have certain additional rights with respect to personal information about you under the California Consumer Privacy Act of 2018 (“CCPA”).

We are required to inform you of:

●      What categories of information we may collect about you, including during the preceding 12 months;

●      The purposes for which we may use your personal information, including during the preceding 12 months;

●      The purposes of which we may share your personal information, including during the preceding 12 months;

●      In the preceding 12 months, we have not sold any personal information of consumers.

You have the right to request to know: (i) the categories of personal information we have collected about you in the last 12 months; (ii) the specific pieces of personal information we have about you; (iii) the categories of sources from which that personal information was collected; (iv) the categories of your personal information that we sold or disclosed in the last 12 months, if applicable; (v) the categories of third parties to whom your personal information was sold or disclosed in the last 12 months; and (vi) the purpose for collecting and selling your personal information, if applicable. These rights are subject to limitations as described in the relevant law. We may deny your request if we need to do so to comply with our legal rights or obligations.

We will not discriminate against any user for exercising their CCPA rights.

You may exercise these rights yourself or you may designate an authorized agent to make these requests on your behalf. To protect your information, we may need to verify your identity before processing your request, including by collecting additional information to verify your identity, such as government issued identification documents. We will not fulfill your request unless you have provided sufficient information for us to reasonably verify you are the individual about whom we collected personal information. We will only use the personal information provided in the verification process to verify your identity or authority to make a request and to track and document request responses, unless you initially provided the information for another purpose. When we verify your agent’s request, we may verify your identity and request a signed document from your agent that authorizes your agent to make the request on your behalf. To protect your personal information, we reserve the right to deny a request from an agent who does not submit proof that they have been authorized by you to act on their behalf.

If you would like to exercise any of these rights, please contact us at team@ostium.io. 

European Economic Area, the United Kingdom, and Switzerland

If you are a data subject in the European Economic Area, the United Kingdom, or Switzerland, you have certain rights with respect to your personal data pursuant to the General Data Protection Regulation of the European Union (“GDPR”) and similar laws. This section applies to you.

References to “personal information” in this Policy are equivalent to “personal data” as defined under GDPR.

We process your personal data as necessary and in reliance on the legal bases below, in order to:

●      Provide access to and improve the Services;

●      Comply with applicable laws and our legal obligations, and prevent fraud;

●      Ensure safety and security of your data, the Services and the Company;

●      Send communications, or for research or analytics; and

●      Comply with your consent, which may be withdrawn at any time by communicating your withdrawal to us.

You may: (a) ask whether we have any personal data about you and request a copy of such personal data; (b) request that we update or correct inaccuracies in your personal data; (c) request that we delete your personal data; (d) request a portable copy of your personal data; (e) request that we restrict the processing of your personal data if such processing is inappropriate; and (f) object to our processing of your personal data. These rights are subject to applicable law.

If you would like to exercise any of these rights, please contact us.  To protect your information, we may need to verify your identity before processing your request, including by collecting additional information about your identity, such as government issued identification documents.

If your personal information is subject to the applicable data protection laws of the European Economic Area, Switzerland, or the United Kingdom, you have the right to lodge a complaint with the competent supervisory authority or attorney general if you believe our processing of your personal information violates applicable law.

Contact Us

If you have any questions about this Policy or how we collect, use, or share your information, please contact us at team@ostium.io.