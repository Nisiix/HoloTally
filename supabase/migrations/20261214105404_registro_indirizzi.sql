-- HoloTally · registro iniziale degli indirizzi delle piattaforme
-- Fonte: docs/DATI-ONCHAIN.md (indirizzi pubblici da DefiLlama dimension-adapters e Varible, 14/12/2026).
-- verificato = false finché la Fase 0 non li conferma su wallet reali.

insert into public.indirizzi_piattaforma (piattaforma, chain, indirizzo, ruolo, valido_da, valido_a, fonte, note)
select v.piattaforma::public.piattaforma, v.chain::public.chain,
       case when v.chain = 'solana' then v.indirizzo else lower(v.indirizzo) end,
       v.ruolo::public.ruolo_indirizzo, v.valido_da::date, v.valido_a::date,
       'DATI-ONCHAIN.md, 14/12/2026 (da riverificare in Fase 0)', v.note
from (values
  -- Token di pagamento
  ('collector_crypt', 'solana', 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v', 'token_pagamento', null, null, 'USDC su Solana'),
  ('phygitals', 'solana', 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v', 'token_pagamento', null, null, 'USDC su Solana'),
  ('beezie', 'solana', 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v', 'token_pagamento', null, null, 'USDC su Solana'),
  ('courtyard', 'polygon', '0x3c499c542cef5e3811e1192ce70d8cc03d5c3359', 'token_pagamento', null, null, 'USDC nativo su Polygon'),

  -- Collector Crypt · Solana
  ('collector_crypt', 'solana', 'GachaNgyXTU3zFogQ8Z5jR2BLXs8215X2AtEH18VxJq3', 'raccolta', null, null, 'Wallet di raccolta attivo; paga anche i buyback'),
  ('collector_crypt', 'solana', 'GachazZscHZ5bn3vnq1yEC4zpYdhAYJBzuKJwSJksc9z', 'raccolta', null, '2025-11-30', 'Dismesso prima di dicembre 2025: solo storico'),
  ('collector_crypt', 'solana', '96DULv1BqYfe5wyMr6pVUNC6Uyrtj6yr3tNi6VtfwW9s', 'canale_carta', null, null, 'Ricariche a blocchi della carta di credito, non attribuibili al singolo utente'),
  ('collector_crypt', 'solana', '21KhtC7y2JGYvwc8dcGqTdbrudbM8fgMPJsVwxRQqdY8', 'team', null, null, null),
  ('collector_crypt', 'solana', '8373hLiAEXxaJ3oV7SRzx4KHwurEg9rEG98tUPj1sdtX', 'team', null, null, null),
  ('collector_crypt', 'solana', '96DULv1BqYfe5wyMr6pVUNC6Uyrtj6yr3tNi6VtfwW9s', 'team', null, null, null),
  ('collector_crypt', 'solana', 'BAxTk97HsaJqbnbFmTiQTaL4KSRvJ8Y65ArZCsP6vA5M', 'team', null, null, null),
  ('collector_crypt', 'solana', 'Cc4pHGnoaRWL1WnHsV517T3YvQn5gLDBMiuVXkF9rZhK', 'team', null, null, null),
  ('collector_crypt', 'solana', 'DFEstpYN3fsz93AC9v2ujzPPngPgodqH2xxopuyfSsAE', 'team', null, null, null),
  ('collector_crypt', 'solana', 'DQPERZ9e86pNJ4mhUnCEP8V75yxZofsipoVrRWT5Wdxd', 'team', null, null, null),
  ('collector_crypt', 'solana', 'DwMFE83LZM8AsHyyPTPncp2BD7uqHFmc4Q4CV6Yejqwa', 'team', null, null, null),
  ('collector_crypt', 'solana', 'EpicWWZspT1trKndbDDr29ULViN56rN5vofWSKZp8ePF', 'team', null, null, null),
  ('collector_crypt', 'solana', 'GachaNgyXTU3zFogQ8Z5jR2BLXs8215X2AtEH18VxJq3', 'team', null, null, null),
  ('collector_crypt', 'solana', 'GachazZscHZ5bn3vnq1yEC4zpYdhAYJBzuKJwSJksc9z', 'team', null, null, null),
  ('collector_crypt', 'solana', 'HW2HRqN1pXQGH9GfP9xet4XwqtLqFyYGDNRKjUAVgh9u', 'team', null, null, null),
  ('collector_crypt', 'solana', 'HiGHqwYddP5N2waqUmXPdaASpMpUEvfqPr2fSawctEb', 'team', null, null, null),
  ('collector_crypt', 'solana', 'HighJBfnAaqH9cKkeMErQFJZ4ATxQJwxqFupX6zaKTns', 'team', null, null, null),
  ('collector_crypt', 'solana', 'LGNDXqcm6U57QQ6Ad7icZ6oizkAVKRWrw97KwZy5nVf', 'team', null, null, null),
  ('collector_crypt', 'solana', 'LGNDfXQFMiRMz3qqTNAREmRFQutMvazqqRrzn5i98uj', 'team', null, null, null),
  ('collector_crypt', 'solana', 'Low6UekJP3QrFVMfNRTL8CPK2SiGFhvp57sgF2pkmVu', 'team', null, null, null),
  ('collector_crypt', 'solana', 'Lowq9dkpY43VpjfYeRjtKfGA6JtB7HaMmwQgXkjHLvN', 'team', null, null, null),
  ('collector_crypt', 'solana', 'Mid9NeCpPNxP59fAdsLgMLy7BYexxXFw52ZP58Jrney', 'team', null, null, null),
  ('collector_crypt', 'solana', 'SPrT7eFrCM9UJ4j7Xf9iktKCoBwJjfykFbiNbRsKQm8', 'team', null, null, null),
  ('collector_crypt', 'solana', 'SportGmqffp9zC3VZV7Wwz6s2nCkEB5Q3nVwKGU4esD', 'team', null, null, null),
  ('collector_crypt', 'solana', 'cc3novbXuNSe292qKH2gGhxToaWjuBvJbA7zQf8NVxi', 'team', null, null, null),
  ('collector_crypt', 'solana', 'epiC3zkqa1RfcPMMM1Kc8m3GZGDwF2RmjbfA3g1BBjn', 'team', null, null, null),
  ('collector_crypt', 'solana', 'jrS7Pbn38wKiPsXbyNhGCr3icfXuJxdytZr1N4TwdFu', 'team', null, null, null),
  ('collector_crypt', 'solana', 'miDtj3vgdxVykHzRyFwyG8MXpvK8eQqamSLVdBr7WPt', 'team', null, null, null),
  ('collector_crypt', 'solana', 'onePMfirJs2Rx3eixoPnjY6NHiaC74pkQ2k313K2Lxs', 'team', null, null, null),

  -- Collector Crypt · Base (contratti gacha con eventi Paid, PaidWithSignature, SoldBack)
  ('collector_crypt', 'base', '0x4d56B148624e17FD53c08D1C4998e8e3945bDE28', 'raccolta', null, null, 'Contratto gacha: Paid, PaidWithSignature, SoldBack'),
  ('collector_crypt', 'base', '0xcAf560ff1Df73ab51FdB5eEDB834581cbc82611f', 'raccolta', null, null, 'Contratto gacha: Paid, PaidWithSignature, SoldBack'),
  ('collector_crypt', 'base', '0x712b45b8a65a17888105e20a110101791fd102a5', 'team', null, null, null),
  ('collector_crypt', 'base', '0x9794b4215a437d4468b7d1a1b4da1d3cf607feec', 'team', null, null, null),
  ('collector_crypt', 'base', '0x934edb099ff7d5b861dd65b64dc735ac986c0956', 'team', null, null, null),
  ('collector_crypt', 'base', '0x6903e3e3621d9fce7acfb9714da61bc03a60aa00', 'team', null, null, null),
  ('collector_crypt', 'base', '0x1f4b1a9f43fb7be7923a9f48b12ac23cb377702b', 'team', null, null, null),

  -- Courtyard · Polygon
  ('courtyard', 'polygon', '0x251be3a17af4892035c37ebf5890f4a4d889dcad', 'registro', null, null, 'Registro ERC-721; elenca minter e operatori'),
  ('courtyard', 'polygon', '0x39cb23e079084cfd3e0e1bee896fbf9175fa10fb', 'canale_carta', '2026-05-26', null, 'Minter del canale carta (Stripe)'),
  ('courtyard', 'polygon', '0x66dbff2ce099d19b4e8c5dc8b254ec7aeaf5e642', 'buyback', null, null, 'Wallet operativo: bidder dei buyback in TradeExecuted'),
  ('courtyard', 'polygon', '0xedf073581267d82b6e4fd63b5fb288f1876555cd', 'raccolta', null, null, 'Indirizzo di incasso'),
  ('courtyard', 'polygon', '0x5e9e7841198c34bad39c7344c6e2829ebf39b8b3', 'raccolta', null, null, 'Indirizzo di incasso'),
  ('courtyard', 'polygon', '0xda92c437e599b2c973229ca2ae5fb17ec2cf04a9', 'raccolta', null, null, 'Indirizzo di incasso'),
  ('courtyard', 'polygon', '0x92714d4827fa2e396d9f753976cc8a3d395b8064', 'raccolta', null, null, 'Indirizzo di incasso'),
  ('courtyard', 'polygon', '0x5556bc8e4c6482e39197425e96e9fb5ef5ba05d2', 'raccolta', null, null, 'Indirizzo di incasso'),
  ('courtyard', 'polygon', '0x7fc1afb29861fd4a7dfb7859b5271d3c75e4abbd', 'raccolta', null, null, 'Indirizzo di incasso'),
  ('courtyard', 'polygon', '0x4cd41debc6d038317379df1d059938894362ef7f', 'raccolta', null, null, 'Indirizzo di incasso'),
  ('courtyard', 'polygon', '0x13e7cdcabce0fca98df4eb5d34619144d45b6b76', 'raccolta', null, null, 'Indirizzo di incasso'),
  ('courtyard', 'polygon', '0x43f1c23fbf8e3fb964a1337b1e697f04f7e38a5c', 'raccolta', null, null, 'Indirizzo di incasso'),
  ('courtyard', 'polygon', '0x7ee9f40d48f4e58dc9f21fbd2335c4f2ec1f3d78', 'raccolta', null, null, 'Indirizzo di incasso'),
  ('courtyard', 'polygon', '0x33d39c79582704fc3fae79e818889cacb8cf5e6c', 'raccolta', null, null, 'Indirizzo di incasso'),
  ('courtyard', 'polygon', '0x0fc3f443d73d10866d1dff51af4d9f5a31ba2ffc', 'raccolta', null, null, 'Indirizzo di incasso'),
  ('courtyard', 'polygon', '0x554ad79f0c9d512b624b9bfc2e1ffd4cf50cf220', 'raccolta', null, null, 'Indirizzo di incasso'),
  ('courtyard', 'polygon', '0x0af477ac793c3ee69bfcad83e148add148705d79', 'raccolta', null, null, 'Indirizzo di incasso'),
  ('courtyard', 'polygon', '0x5a09ed135b1a9c5bf1a66084d4597d4e9f29ceb1', 'raccolta', null, null, 'Indirizzo di incasso'),
  ('courtyard', 'polygon', '0xa0e6cb4c42f0fe31846c48f2693bfe879bc10534', 'raccolta', null, null, 'Indirizzo di incasso'),
  ('courtyard', 'polygon', '0xfaad7036e8b4f8d5613023476485e49d1eafa044', 'raccolta', null, null, 'Indirizzo di incasso'),
  ('courtyard', 'polygon', '0x29804859dbe973e844c643654269f1e16e546720', 'raccolta', null, null, 'Indirizzo di incasso'),
  ('courtyard', 'polygon', '0xa695dfa7a885ffaafce414ded322d18ea3f24679', 'raccolta', null, null, 'Indirizzo di incasso'),
  ('courtyard', 'polygon', '0x31d058b5e02c8b01c749e6844d86cdd3f2962cd7', 'raccolta', null, null, 'Indirizzo di incasso'),
  ('courtyard', 'polygon', '0x776023a4573bd972c4c3e2a76f611d3c2bef516e', 'raccolta', null, null, 'Indirizzo di incasso'),

  -- Phygitals · Solana
  ('phygitals', 'solana', '62Q9eeDY3eM8A5CnprBGYMPShdBjAzdpBdr71QHsS8dS', 'raccolta', null, null, 'Raccolta; paga anche i buyback'),
  ('phygitals', 'solana', '62Q9eeDY3eM8A5CnprBGYMPShdBjAzdpBdr71QHsS8dS', 'buyback', null, null, null),
  ('phygitals', 'solana', '42oNTirN62M3MkA52KiTTGyf9RnDh2YvqNdpFSgkf97e', 'raccolta', null, null, null),
  ('phygitals', 'solana', '5sn2nniGv88bxzxBDkqWP6i8bejsr9WwCpZXq2ZkLHgf', 'interno', null, null, 'Indirizzo interno da escludere'),
  ('phygitals', 'solana', '4SabGkbLc9uxzrq4f1Es9tJPZfHVzP28kwSosR2sYJRt', 'interno', null, null, 'Estrazioni a premio (lucky draw): da classificare in Fase 0'),
  ('phygitals', 'solana', '2CEe9G68EqWmer21DhRhxJ3coUvRspDxT9NJuc2PJYo5', 'commissioni', null, null, 'Royalty del marketplace'),

  -- Beezie · Base
  ('beezie', 'base', '0x8B50BAB7464764f6d102a9819B7db967256Db14c', 'factory', null, null, 'Factory delle claw machine (ClawMachineCreated) dal blocco 40451500'),
  ('beezie', 'base', '0x80d7C04B738eF379971a6b73f25B1A71ea1c820D', 'operatore', null, null, 'BidRouter dei buyback (swap-back), da validare'),
  ('beezie', 'base', '0xaa9cfaa6cab4d3bfeeab5dee99401df22f855a6b', 'interno', null, null, 'Gestione claw machine'),
  ('beezie', 'base', '0x2129836a9ee21cD92129B05453F4Bdbd879566D7', 'interno', null, null, 'Gestione claw machine'),
  ('beezie', 'base', '0x46e2Af76235d2fb959cf725f73443042a9aF7080', 'interno', null, null, 'Gestione claw machine'),
  ('beezie', 'base', '0x279Dd5eE509783D04F002FDFc3d688a911557305', 'interno', null, null, 'Gestione claw machine'),
  ('beezie', 'base', '0x61aA186Be094041F5C8C41c6AadF210532111fDc', 'interno', null, null, 'Gestione claw machine'),
  ('beezie', 'base', '0xBa2b26Dd25C57838B7E500c539e0d85293d96FD4', 'interno', null, null, 'Gestione claw machine'),
  ('beezie', 'base', '0xa69D72428AfFcCEcAc7C2fa91492480273E41200', 'interno', null, null, 'Gestione claw machine'),
  ('beezie', 'base', '0x48C27EF6218Bc4f0714dd00df6941868B1afa54a', 'interno', null, null, 'Gestione claw machine'),
  ('beezie', 'base', '0x69daaBeD9750a96F0eE7340b800930366D9dC976', 'interno', null, null, 'Gestione claw machine'),
  ('beezie', 'base', '0x3BD1141C1dc3E74197411452DcAd9B1b2b6329F2', 'interno', null, null, 'Gestione claw machine'),

  -- Beezie · Solana
  ('beezie', 'solana', 'BZCjgSRmWWGijSDrSBEzx47Yx9WTvqrhWCff5kVA7VsM', 'programma', null, null, 'Programma claw; evento BuybackExecuted'),
  ('beezie', 'solana', 'ppUYoqfCmntA9MBtH5PjD1HS3WQQUw58PmpzbNA4e4p', 'commissioni', null, null, 'Commissioni del marketplace'),
  ('beezie', 'solana', 'DVNnFArZavoagFdyHyEYH9gmRRoma2vLW5dsy8Y2q9WR', 'commissioni', null, null, 'Commissioni del marketplace')
) as v (piattaforma, chain, indirizzo, ruolo, valido_da, valido_a, note);
