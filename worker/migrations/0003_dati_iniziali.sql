-- HoloTally · dati iniziali: impostazioni e registro degli indirizzi delle piattaforme
-- Stesso contenuto delle migrazioni Postgres 20261214105206_schema.sql e 20261214105404_registro_indirizzi.sql.

-- Il Pro si attiva alla fine della Fase 2.
insert into impostazioni (chiave, valore) values ('pro_attivo', 'false');

-- Registro iniziale degli indirizzi delle piattaforme.
-- Fonte: docs/DATI-ONCHAIN.md (indirizzi pubblici da DefiLlama dimension-adapters e Varible, 14/12/2026).
-- verificato = 0 finché la Fase 0 non li conferma su wallet reali. Gli indirizzi EVM sono già in minuscolo.
insert into indirizzi_piattaforma (piattaforma, chain, indirizzo, ruolo, valido_da, valido_a, fonte, note)
select column1, column2, column3, column4, column5, column6, 'DATI-ONCHAIN.md, 14/12/2026 (da riverificare in Fase 0)', column7
from (values
  -- Token di pagamento
  ('collector_crypt', 'solana', 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v', 'token_pagamento', NULL, NULL, 'USDC su Solana'),
  ('phygitals', 'solana', 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v', 'token_pagamento', NULL, NULL, 'USDC su Solana'),
  ('beezie', 'solana', 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v', 'token_pagamento', NULL, NULL, 'USDC su Solana'),
  ('courtyard', 'polygon', '0x3c499c542cef5e3811e1192ce70d8cc03d5c3359', 'token_pagamento', NULL, NULL, 'USDC nativo su Polygon'),

  -- Collector Crypt · Solana
  ('collector_crypt', 'solana', 'GachaNgyXTU3zFogQ8Z5jR2BLXs8215X2AtEH18VxJq3', 'raccolta', NULL, NULL, 'Wallet di raccolta attivo; paga anche i buyback'),
  ('collector_crypt', 'solana', 'GachazZscHZ5bn3vnq1yEC4zpYdhAYJBzuKJwSJksc9z', 'raccolta', NULL, '2025-11-30', 'Dismesso prima di dicembre 2025: solo storico'),
  ('collector_crypt', 'solana', '96DULv1BqYfe5wyMr6pVUNC6Uyrtj6yr3tNi6VtfwW9s', 'canale_carta', NULL, NULL, 'Ricariche a blocchi della carta di credito, non attribuibili al singolo utente'),
  ('collector_crypt', 'solana', '21KhtC7y2JGYvwc8dcGqTdbrudbM8fgMPJsVwxRQqdY8', 'team', NULL, NULL, NULL),
  ('collector_crypt', 'solana', '8373hLiAEXxaJ3oV7SRzx4KHwurEg9rEG98tUPj1sdtX', 'team', NULL, NULL, NULL),
  ('collector_crypt', 'solana', '96DULv1BqYfe5wyMr6pVUNC6Uyrtj6yr3tNi6VtfwW9s', 'team', NULL, NULL, NULL),
  ('collector_crypt', 'solana', 'BAxTk97HsaJqbnbFmTiQTaL4KSRvJ8Y65ArZCsP6vA5M', 'team', NULL, NULL, NULL),
  ('collector_crypt', 'solana', 'Cc4pHGnoaRWL1WnHsV517T3YvQn5gLDBMiuVXkF9rZhK', 'team', NULL, NULL, NULL),
  ('collector_crypt', 'solana', 'DFEstpYN3fsz93AC9v2ujzPPngPgodqH2xxopuyfSsAE', 'team', NULL, NULL, NULL),
  ('collector_crypt', 'solana', 'DQPERZ9e86pNJ4mhUnCEP8V75yxZofsipoVrRWT5Wdxd', 'team', NULL, NULL, NULL),
  ('collector_crypt', 'solana', 'DwMFE83LZM8AsHyyPTPncp2BD7uqHFmc4Q4CV6Yejqwa', 'team', NULL, NULL, NULL),
  ('collector_crypt', 'solana', 'EpicWWZspT1trKndbDDr29ULViN56rN5vofWSKZp8ePF', 'team', NULL, NULL, NULL),
  ('collector_crypt', 'solana', 'GachaNgyXTU3zFogQ8Z5jR2BLXs8215X2AtEH18VxJq3', 'team', NULL, NULL, NULL),
  ('collector_crypt', 'solana', 'GachazZscHZ5bn3vnq1yEC4zpYdhAYJBzuKJwSJksc9z', 'team', NULL, NULL, NULL),
  ('collector_crypt', 'solana', 'HW2HRqN1pXQGH9GfP9xet4XwqtLqFyYGDNRKjUAVgh9u', 'team', NULL, NULL, NULL),
  ('collector_crypt', 'solana', 'HiGHqwYddP5N2waqUmXPdaASpMpUEvfqPr2fSawctEb', 'team', NULL, NULL, NULL),
  ('collector_crypt', 'solana', 'HighJBfnAaqH9cKkeMErQFJZ4ATxQJwxqFupX6zaKTns', 'team', NULL, NULL, NULL),
  ('collector_crypt', 'solana', 'LGNDXqcm6U57QQ6Ad7icZ6oizkAVKRWrw97KwZy5nVf', 'team', NULL, NULL, NULL),
  ('collector_crypt', 'solana', 'LGNDfXQFMiRMz3qqTNAREmRFQutMvazqqRrzn5i98uj', 'team', NULL, NULL, NULL),
  ('collector_crypt', 'solana', 'Low6UekJP3QrFVMfNRTL8CPK2SiGFhvp57sgF2pkmVu', 'team', NULL, NULL, NULL),
  ('collector_crypt', 'solana', 'Lowq9dkpY43VpjfYeRjtKfGA6JtB7HaMmwQgXkjHLvN', 'team', NULL, NULL, NULL),
  ('collector_crypt', 'solana', 'Mid9NeCpPNxP59fAdsLgMLy7BYexxXFw52ZP58Jrney', 'team', NULL, NULL, NULL),
  ('collector_crypt', 'solana', 'SPrT7eFrCM9UJ4j7Xf9iktKCoBwJjfykFbiNbRsKQm8', 'team', NULL, NULL, NULL),
  ('collector_crypt', 'solana', 'SportGmqffp9zC3VZV7Wwz6s2nCkEB5Q3nVwKGU4esD', 'team', NULL, NULL, NULL),
  ('collector_crypt', 'solana', 'cc3novbXuNSe292qKH2gGhxToaWjuBvJbA7zQf8NVxi', 'team', NULL, NULL, NULL),
  ('collector_crypt', 'solana', 'epiC3zkqa1RfcPMMM1Kc8m3GZGDwF2RmjbfA3g1BBjn', 'team', NULL, NULL, NULL),
  ('collector_crypt', 'solana', 'jrS7Pbn38wKiPsXbyNhGCr3icfXuJxdytZr1N4TwdFu', 'team', NULL, NULL, NULL),
  ('collector_crypt', 'solana', 'miDtj3vgdxVykHzRyFwyG8MXpvK8eQqamSLVdBr7WPt', 'team', NULL, NULL, NULL),
  ('collector_crypt', 'solana', 'onePMfirJs2Rx3eixoPnjY6NHiaC74pkQ2k313K2Lxs', 'team', NULL, NULL, NULL),

  -- Collector Crypt · Base (contratti gacha con eventi Paid, PaidWithSignature, SoldBack)
  ('collector_crypt', 'base', '0x4d56b148624e17fd53c08d1c4998e8e3945bde28', 'raccolta', NULL, NULL, 'Contratto gacha: Paid, PaidWithSignature, SoldBack'),
  ('collector_crypt', 'base', '0xcaf560ff1df73ab51fdb5eedb834581cbc82611f', 'raccolta', NULL, NULL, 'Contratto gacha: Paid, PaidWithSignature, SoldBack'),
  ('collector_crypt', 'base', '0x712b45b8a65a17888105e20a110101791fd102a5', 'team', NULL, NULL, NULL),
  ('collector_crypt', 'base', '0x9794b4215a437d4468b7d1a1b4da1d3cf607feec', 'team', NULL, NULL, NULL),
  ('collector_crypt', 'base', '0x934edb099ff7d5b861dd65b64dc735ac986c0956', 'team', NULL, NULL, NULL),
  ('collector_crypt', 'base', '0x6903e3e3621d9fce7acfb9714da61bc03a60aa00', 'team', NULL, NULL, NULL),
  ('collector_crypt', 'base', '0x1f4b1a9f43fb7be7923a9f48b12ac23cb377702b', 'team', NULL, NULL, NULL),

  -- Courtyard · Polygon
  ('courtyard', 'polygon', '0x251be3a17af4892035c37ebf5890f4a4d889dcad', 'registro', NULL, NULL, 'Registro ERC-721; elenca minter e operatori'),
  ('courtyard', 'polygon', '0x39cb23e079084cfd3e0e1bee896fbf9175fa10fb', 'canale_carta', '2026-05-26', NULL, 'Minter del canale carta (Stripe)'),
  ('courtyard', 'polygon', '0x66dbff2ce099d19b4e8c5dc8b254ec7aeaf5e642', 'buyback', NULL, NULL, 'Wallet operativo: bidder dei buyback in TradeExecuted'),
  ('courtyard', 'polygon', '0xedf073581267d82b6e4fd63b5fb288f1876555cd', 'raccolta', NULL, NULL, 'Indirizzo di incasso'),
  ('courtyard', 'polygon', '0x5e9e7841198c34bad39c7344c6e2829ebf39b8b3', 'raccolta', NULL, NULL, 'Indirizzo di incasso'),
  ('courtyard', 'polygon', '0xda92c437e599b2c973229ca2ae5fb17ec2cf04a9', 'raccolta', NULL, NULL, 'Indirizzo di incasso'),
  ('courtyard', 'polygon', '0x92714d4827fa2e396d9f753976cc8a3d395b8064', 'raccolta', NULL, NULL, 'Indirizzo di incasso'),
  ('courtyard', 'polygon', '0x5556bc8e4c6482e39197425e96e9fb5ef5ba05d2', 'raccolta', NULL, NULL, 'Indirizzo di incasso'),
  ('courtyard', 'polygon', '0x7fc1afb29861fd4a7dfb7859b5271d3c75e4abbd', 'raccolta', NULL, NULL, 'Indirizzo di incasso'),
  ('courtyard', 'polygon', '0x4cd41debc6d038317379df1d059938894362ef7f', 'raccolta', NULL, NULL, 'Indirizzo di incasso'),
  ('courtyard', 'polygon', '0x13e7cdcabce0fca98df4eb5d34619144d45b6b76', 'raccolta', NULL, NULL, 'Indirizzo di incasso'),
  ('courtyard', 'polygon', '0x43f1c23fbf8e3fb964a1337b1e697f04f7e38a5c', 'raccolta', NULL, NULL, 'Indirizzo di incasso'),
  ('courtyard', 'polygon', '0x7ee9f40d48f4e58dc9f21fbd2335c4f2ec1f3d78', 'raccolta', NULL, NULL, 'Indirizzo di incasso'),
  ('courtyard', 'polygon', '0x33d39c79582704fc3fae79e818889cacb8cf5e6c', 'raccolta', NULL, NULL, 'Indirizzo di incasso'),
  ('courtyard', 'polygon', '0x0fc3f443d73d10866d1dff51af4d9f5a31ba2ffc', 'raccolta', NULL, NULL, 'Indirizzo di incasso'),
  ('courtyard', 'polygon', '0x554ad79f0c9d512b624b9bfc2e1ffd4cf50cf220', 'raccolta', NULL, NULL, 'Indirizzo di incasso'),
  ('courtyard', 'polygon', '0x0af477ac793c3ee69bfcad83e148add148705d79', 'raccolta', NULL, NULL, 'Indirizzo di incasso'),
  ('courtyard', 'polygon', '0x5a09ed135b1a9c5bf1a66084d4597d4e9f29ceb1', 'raccolta', NULL, NULL, 'Indirizzo di incasso'),
  ('courtyard', 'polygon', '0xa0e6cb4c42f0fe31846c48f2693bfe879bc10534', 'raccolta', NULL, NULL, 'Indirizzo di incasso'),
  ('courtyard', 'polygon', '0xfaad7036e8b4f8d5613023476485e49d1eafa044', 'raccolta', NULL, NULL, 'Indirizzo di incasso'),
  ('courtyard', 'polygon', '0x29804859dbe973e844c643654269f1e16e546720', 'raccolta', NULL, NULL, 'Indirizzo di incasso'),
  ('courtyard', 'polygon', '0xa695dfa7a885ffaafce414ded322d18ea3f24679', 'raccolta', NULL, NULL, 'Indirizzo di incasso'),
  ('courtyard', 'polygon', '0x31d058b5e02c8b01c749e6844d86cdd3f2962cd7', 'raccolta', NULL, NULL, 'Indirizzo di incasso'),
  ('courtyard', 'polygon', '0x776023a4573bd972c4c3e2a76f611d3c2bef516e', 'raccolta', NULL, NULL, 'Indirizzo di incasso'),

  -- Phygitals · Solana
  ('phygitals', 'solana', '62Q9eeDY3eM8A5CnprBGYMPShdBjAzdpBdr71QHsS8dS', 'raccolta', NULL, NULL, 'Raccolta; paga anche i buyback'),
  ('phygitals', 'solana', '62Q9eeDY3eM8A5CnprBGYMPShdBjAzdpBdr71QHsS8dS', 'buyback', NULL, NULL, NULL),
  ('phygitals', 'solana', '42oNTirN62M3MkA52KiTTGyf9RnDh2YvqNdpFSgkf97e', 'raccolta', NULL, NULL, NULL),
  ('phygitals', 'solana', '5sn2nniGv88bxzxBDkqWP6i8bejsr9WwCpZXq2ZkLHgf', 'interno', NULL, NULL, 'Indirizzo interno da escludere'),
  ('phygitals', 'solana', '4SabGkbLc9uxzrq4f1Es9tJPZfHVzP28kwSosR2sYJRt', 'interno', NULL, NULL, 'Estrazioni a premio (lucky draw): da classificare in Fase 0'),
  ('phygitals', 'solana', '2CEe9G68EqWmer21DhRhxJ3coUvRspDxT9NJuc2PJYo5', 'commissioni', NULL, NULL, 'Royalty del marketplace'),

  -- Beezie · Base
  ('beezie', 'base', '0x8b50bab7464764f6d102a9819b7db967256db14c', 'factory', NULL, NULL, 'Factory delle claw machine (ClawMachineCreated) dal blocco 40451500'),
  ('beezie', 'base', '0x80d7c04b738ef379971a6b73f25b1a71ea1c820d', 'operatore', NULL, NULL, 'BidRouter dei buyback (swap-back), da validare'),
  ('beezie', 'base', '0xaa9cfaa6cab4d3bfeeab5dee99401df22f855a6b', 'interno', NULL, NULL, 'Gestione claw machine'),
  ('beezie', 'base', '0x2129836a9ee21cd92129b05453f4bdbd879566d7', 'interno', NULL, NULL, 'Gestione claw machine'),
  ('beezie', 'base', '0x46e2af76235d2fb959cf725f73443042a9af7080', 'interno', NULL, NULL, 'Gestione claw machine'),
  ('beezie', 'base', '0x279dd5ee509783d04f002fdfc3d688a911557305', 'interno', NULL, NULL, 'Gestione claw machine'),
  ('beezie', 'base', '0x61aa186be094041f5c8c41c6aadf210532111fdc', 'interno', NULL, NULL, 'Gestione claw machine'),
  ('beezie', 'base', '0xba2b26dd25c57838b7e500c539e0d85293d96fd4', 'interno', NULL, NULL, 'Gestione claw machine'),
  ('beezie', 'base', '0xa69d72428affccecac7c2fa91492480273e41200', 'interno', NULL, NULL, 'Gestione claw machine'),
  ('beezie', 'base', '0x48c27ef6218bc4f0714dd00df6941868b1afa54a', 'interno', NULL, NULL, 'Gestione claw machine'),
  ('beezie', 'base', '0x69daabed9750a96f0ee7340b800930366d9dc976', 'interno', NULL, NULL, 'Gestione claw machine'),
  ('beezie', 'base', '0x3bd1141c1dc3e74197411452dcad9b1b2b6329f2', 'interno', NULL, NULL, 'Gestione claw machine'),

  -- Beezie · Solana
  ('beezie', 'solana', 'BZCjgSRmWWGijSDrSBEzx47Yx9WTvqrhWCff5kVA7VsM', 'programma', NULL, NULL, 'Programma claw; evento BuybackExecuted'),
  ('beezie', 'solana', 'ppUYoqfCmntA9MBtH5PjD1HS3WQQUw58PmpzbNA4e4p', 'commissioni', NULL, NULL, 'Commissioni del marketplace'),
  ('beezie', 'solana', 'DVNnFArZavoagFdyHyEYH9gmRRoma2vLW5dsy8Y2q9WR', 'commissioni', NULL, NULL, 'Commissioni del marketplace')
);
