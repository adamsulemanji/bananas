# Bananagrams

The word tile game, solo or with 2–8 friends. Live at https://bananas.adamsulemanji.com.

## Run it locally

```bash
npm install
npm run dev     # pages and multiplayer server on http://localhost:3000
npm test
```

## How it fits together

- `src/utils/placement.ts`, `src/utils/soloGame.ts`: tile movement and the solo bag, as pure functions
- `server/room.js`, `server/rules.js`: the multiplayer game. The server owns the bag and checks every peel
- `server/gameService.js`: connects rooms to players. Runs on `localServer.js` + `memoryStore.js`
  locally, and on `lambda.js` + `dynamoStore.js` in AWS
- `src/hooks/useTileTable.ts`: every way to move tiles (drag, tap, type, undo), shared by solo and multiplayer
- `src/utils/daily.ts`: the daily puzzle, generated from the date
- `public/words.txt`: the dictionary, one word per line. Must stay sorted

## Deploy

```bash
(cd infra && npm install)   # first time only
npm run deploy
```

This builds the site and deploys `BananasStack` with your AWS credentials (us-east-1). Pushing to
GitHub runs the tests but does not deploy.

Nothing runs while nobody is playing. Lambda, DynamoDB and CloudFront fit in AWS's always-free
allowances. The metered parts are WebSocket messages ($1 per million) and a few MB of S3. The table
uses 10 read/write units of the 25 that are free per region, across all tables in the account.
