# Dati on-chain: dove si leggono spese, buyback e trasferimenti

Fonte: codice open source di [DefiLlama dimension-adapters](https://github.com/DefiLlama/dimension-adapters) (file `fees/collector-crypt`, `fees/courtyard`, `fees/phygitals`, `fees/beezie.ts`, versione del 14 dicembre 2026) e query pubbliche di [Varible](https://github.com/yshih27/variables) (cartella `dune/`). Sono **indirizzi pubblici e nomi di eventi**, non codice da copiare: query e decodificatori si scrivono da zero. **Ogni indirizzo va riverificato sulla blockchain in Fase 0** su 3-5 wallet reali, perché le piattaforme li cambiano.

Token di pagamento:
- USDC su Solana: `EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v`
- USDC nativo su Polygon: `0x3c499c542cef5e3811e1192ce70d8cc03d5c3359`

## Collector Crypt (Solana; anche Base, Robinhood Chain, Arbitrum)

**Acquisto pack (Solana):** trasferimento USDC dal wallet dell'utente al wallet di raccolta, escludendo i mittenti del team.
- Wallet di raccolta attivo: `GachaNgyXTU3zFogQ8Z5jR2BLXs8215X2AtEH18VxJq3`
- Wallet di raccolta dismesso prima di dicembre 2025 (solo storico): `GachazZscHZ5bn3vnq1yEC4zpYdhAYJBzuKJwSJksc9z`
- Canale carta di credito (ricariche a blocchi, non attribuibili al singolo utente): `96DULv1BqYfe5wyMr6pVUNC6Uyrtj6yr3tNi6VtfwW9s`

**Buyback (Solana):** trasferimento USDC dai wallet di raccolta a un wallet non del team. Conta come buyback solo se il destinatario ha anche comprato pack.

**Indirizzi del team da escludere (26):**
- `21KhtC7y2JGYvwc8dcGqTdbrudbM8fgMPJsVwxRQqdY8`
- `8373hLiAEXxaJ3oV7SRzx4KHwurEg9rEG98tUPj1sdtX`
- `96DULv1BqYfe5wyMr6pVUNC6Uyrtj6yr3tNi6VtfwW9s`
- `BAxTk97HsaJqbnbFmTiQTaL4KSRvJ8Y65ArZCsP6vA5M`
- `Cc4pHGnoaRWL1WnHsV517T3YvQn5gLDBMiuVXkF9rZhK`
- `DFEstpYN3fsz93AC9v2ujzPPngPgodqH2xxopuyfSsAE`
- `DQPERZ9e86pNJ4mhUnCEP8V75yxZofsipoVrRWT5Wdxd`
- `DwMFE83LZM8AsHyyPTPncp2BD7uqHFmc4Q4CV6Yejqwa`
- `EpicWWZspT1trKndbDDr29ULViN56rN5vofWSKZp8ePF`
- `GachaNgyXTU3zFogQ8Z5jR2BLXs8215X2AtEH18VxJq3`
- `GachazZscHZ5bn3vnq1yEC4zpYdhAYJBzuKJwSJksc9z`
- `HW2HRqN1pXQGH9GfP9xet4XwqtLqFyYGDNRKjUAVgh9u`
- `HiGHqwYddP5N2waqUmXPdaASpMpUEvfqPr2fSawctEb`
- `HighJBfnAaqH9cKkeMErQFJZ4ATxQJwxqFupX6zaKTns`
- `LGNDXqcm6U57QQ6Ad7icZ6oizkAVKRWrw97KwZy5nVf`
- `LGNDfXQFMiRMz3qqTNAREmRFQutMvazqqRrzn5i98uj`
- `Low6UekJP3QrFVMfNRTL8CPK2SiGFhvp57sgF2pkmVu`
- `Lowq9dkpY43VpjfYeRjtKfGA6JtB7HaMmwQgXkjHLvN`
- `Mid9NeCpPNxP59fAdsLgMLy7BYexxXFw52ZP58Jrney`
- `SPrT7eFrCM9UJ4j7Xf9iktKCoBwJjfykFbiNbRsKQm8`
- `SportGmqffp9zC3VZV7Wwz6s2nCkEB5Q3nVwKGU4esD`
- `cc3novbXuNSe292qKH2gGhxToaWjuBvJbA7zQf8NVxi`
- `epiC3zkqa1RfcPMMM1Kc8m3GZGDwF2RmjbfA3g1BBjn`
- `jrS7Pbn38wKiPsXbyNhGCr3icfXuJxdytZr1N4TwdFu`
- `miDtj3vgdxVykHzRyFwyG8MXpvK8eQqamSLVdBr7WPt`
- `onePMfirJs2Rx3eixoPnjY6NHiaC74pkQ2k313K2Lxs`

**Catene EVM (Base, Robinhood Chain, Arbitrum):** contratti gacha
- `0x4d56B148624e17FD53c08D1C4998e8e3945bDE28`
- `0xcAf560ff1Df73ab51FdB5eEDB834581cbc82611f`

Eventi:
- `Paid(address indexed payer, address indexed token, uint256 amount, string memo)` e `PaidWithSignature(...)`: acquisto, con il pagatore.
- `SoldBack(address indexed seller, uint256 indexed tokenId, uint256 amount, uint256 nonce)`: buyback, con venditore, carta e importo.

Indirizzi EVM del team da escludere:
- `0x712b45b8a65a17888105e20a110101791fd102a5`
- `0x9794b4215a437d4468b7d1a1b4da1d3cf607feec`
- `0x934edb099ff7d5b861dd65b64dc735ac986c0956`
- `0x6903e3e3621d9fce7acfb9714da61bc03a60aa00`
- `0x1f4b1a9f43fb7be7923a9f48b12ac23cb377702b`

**Carte:** pNFT su Solana. Nei metadati: grader, voto, valore assicurato ("Insured Value"). Il numero di certificato non è confermato: da verificare in Fase 0.

## Courtyard (Polygon)

- Registro degli NFT (ERC-721): `0x251be3a17af4892035c37ebf5890f4a4d889dcad`. Le funzioni `listMinterRoleMembers()`, `listTrustedOperatorRoleMembers()` e `listTrustedForwarderRoleMembers()` restituiscono i contratti che coniano le carte e gli operatori del marketplace.

**Acquisto pack:** evento `TokenPurchasedAndMinted(address indexed mintedToAddress, address mintedTokenAddress, uint256 mintedTokenId, address paymentTokenAddress, uint256 paymentAmount)` sui contratti minter; in alternativa, USDC verso i 21 indirizzi di incasso:
- `0xedf073581267d82b6e4fd63b5fb288f1876555cd`
- `0x5e9e7841198c34bad39c7344c6e2829ebf39b8b3`
- `0xda92c437e599b2c973229ca2ae5fb17ec2cf04a9`
- `0x92714d4827fa2e396d9f753976cc8a3d395b8064`
- `0x5556bc8e4c6482e39197425e96e9fb5ef5ba05d2`
- `0x7fc1afb29861fd4a7dfb7859b5271d3c75e4abbd`
- `0x4cd41debc6d038317379df1d059938894362ef7f`
- `0x13e7cdcabce0fca98df4eb5d34619144d45b6b76`
- `0x43f1c23fbf8e3fb964a1337b1e697f04f7e38a5c`
- `0x7ee9f40d48f4e58dc9f21fbd2335c4f2ec1f3d78`
- `0x33d39c79582704fc3fae79e818889cacb8cf5e6c`
- `0x0fc3f443d73d10866d1dff51af4d9f5a31ba2ffc`
- `0x554ad79f0c9d512b624b9bfc2e1ffd4cf50cf220`
- `0x0af477ac793c3ee69bfcad83e148add148705d79`
- `0x5a09ed135b1a9c5bf1a66084d4597d4e9f29ceb1`
- `0xa0e6cb4c42f0fe31846c48f2693bfe879bc10534`
- `0xfaad7036e8b4f8d5613023476485e49d1eafa044`
- `0x29804859dbe973e844c643654269f1e16e546720`
- `0xa695dfa7a885ffaafce414ded322d18ea3f24679`
- `0x31d058b5e02c8b01c749e6844d86cdd3f2962cd7`
- `0x776023a4573bd972c4c3e2a76f611d3c2bef516e`

**Pagamenti con carta (Stripe, da maggio 2026):** contratto minter del canale carta `0x39cb23e079084cfd3e0e1bee896fbf9175fa10fb` (attivo dal 26 maggio 2026). Firma evento `0xbc31c4f1` = canale carta con una parte in USDC; `0x36248cf5` = nessun pagamento on-chain. La carta arriva comunque al wallet dell'utente: la spesa si stima come estrazioni × prezzo del pack.

**Buyback e marketplace:** evento `TradeExecuted(address indexed bidder, address indexed asker, uint256 indexed nftTokenId, address erc20Token, uint256 amount, bytes tradeSignature, uint256 feeAccrued)` sugli operatori del marketplace. È un buyback quando chi compra (`bidder`) è il wallet operativo `0x66dbff2ce099d19b4e8c5dc8b254ec7aeaf5e642`.

**Certificato:** sì. L'impronta nei metadati ha la forma `Graded Pokemon TCG | PSA <numero> | <carta> | PSA <voto>`, protetta dalla [Proof of Integrity](https://docs.courtyard.io/courtyard/technology/proof-of-integrity) (hash keccak256 di impronta + salt).

**Wallet degli utenti:** chi entra con email ha un wallet integrato gestito da Privy, che in genere non firma su altri siti: si aggiunge in sola lettura.

## Phygitals (Solana)

- **Acquisto pack:** USDC verso i wallet di raccolta `62Q9eeDY3eM8A5CnprBGYMPShdBjAzdpBdr71QHsS8dS` e `42oNTirN62M3MkA52KiTTGyf9RnDh2YvqNdpFSgkf97e`.
- **Buyback:** USDC da `62Q9eeDY3eM8A5CnprBGYMPShdBjAzdpBdr71QHsS8dS` all'utente.
- Indirizzo interno da escludere: `5sn2nniGv88bxzxBDkqWP6i8bejsr9WwCpZXq2ZkLHgf`.
- Altri flussi: estrazioni a premio (lucky draw) verso `4SabGkbLc9uxzrq4f1Es9tJPZfHVzP28kwSosR2sYJRt`; royalty del marketplace verso `2CEe9G68EqWmer21DhRhxJ3coUvRspDxT9NJuc2PJYo5`.
- **Certificato:** esposto dall'API pubblica di Phygitals (campo `cert_number`); on-chain da verificare.

## Beezie (Base, Solana; Flow dismesso)

**Base:**
- Factory delle claw machine: `0x8B50BAB7464764f6d102a9819B7db967256Db14c` (evento `ClawMachineCreated(address indexed clawMachine)`, dal blocco 40451500).
- **Acquisto:** evento `Played(address indexed user, uint256 indexed amount)` su ogni claw machine.
- **Buyback (swap-back):** passa dal BidRouter `0x80d7C04B738eF379971a6b73f25B1A71ea1c820D`, finanziato dai wallet di gestione delle claw machine; il pagamento all'utente va ricostruito nella stessa transazione (da validare).

Wallet di gestione delle claw machine:
- `0xaa9cfaa6cab4d3bfeeab5dee99401df22f855a6b`
- `0x2129836a9ee21cD92129B05453F4Bdbd879566D7`
- `0x46e2Af76235d2fb959cf725f73443042a9aF7080`
- `0x279Dd5eE509783D04F002FDFc3d688a911557305`
- `0x61aA186Be094041F5C8C41c6AadF210532111fDc`
- `0xBa2b26Dd25C57838B7E500c539e0d85293d96FD4`
- `0xa69D72428AfFcCEcAc7C2fa91492480273E41200`
- `0x48C27EF6218Bc4f0714dd00df6941868B1afa54a`
- `0x69daaBeD9750a96F0eE7340b800930366D9dC976`
- `0x3BD1141C1dc3E74197411452DcAd9B1b2b6329F2`

**Solana:**
- Programma claw: `BZCjgSRmWWGijSDrSBEzx47Yx9WTvqrhWCff5kVA7VsM`. L'evento `BuybackExecuted` (discriminatore `0xe445a52e51cb9a1d966d9d0a7c1826bd`) contiene utente, NFT, importo lordo, netto e commissione.
- Wallet delle commissioni del marketplace: `ppUYoqfCmntA9MBtH5PjD1HS3WQQUw58PmpzbNA4e4p`, `DVNnFArZavoagFdyHyEYH9gmRRoma2vLW5dsy8Y2q9WR`.

## Limiti noti

1. I pagamenti con carta non sono on-chain: spesa stimata, sempre etichettata.
2. Non tutte le uscite dei wallet di raccolta sono buyback: solo quelle verso wallet che hanno comprato pack, team escluso.
3. Gli indirizzi cambiano: registro con date di validità e controllo giornaliero contro i totali di DefiLlama.
4. Il certificato è on-chain con certezza solo su Courtyard.
5. Il valore delle carte tenute è quello dichiarato dalla piattaforma più l'ultima vendita on-chain.

## Controllo incrociato

DefiLlama pubblica i totali giornalieri per piattaforma con un'API senza chiave, ad esempio `https://api.llama.fi/protocol/courtyard`. La somma dei movimenti letti dall'indicizzatore si confronta ogni giorno con questi totali.
