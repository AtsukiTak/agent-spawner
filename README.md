# GitHub App Webhook Logger

TypeScript で作成した、GitHub App の webhook を受信してログに表示する最小サービスです。  
初期版では webhook の受信、署名検証、イベントのメタ情報ログ出力だけを行います。

## 前提

- Node.js 24 以降
- npm 11 以降

## セットアップ

```bash
npm install
cp .env.example .env
```

`.env` を編集して webhook secret を設定します。

```dotenv
PORT=3000
GITHUB_WEBHOOK_SECRET=replace-with-a-random-secret
```

## 開発

```bash
npm run dev
```

## ビルドと起動

```bash
npm run build
npm start
```

## テスト

```bash
npm test
```

## lint / format

```bash
npm run lint
npm run lint:fix
npm run format:check
npm run format
```

## エンドポイント

- `GET /healthz`
- `POST /webhooks/github`

受信成功時は以下のようなメタ情報を標準出力へ JSON ログで出します。

```json
{
  "level": "info",
  "timestamp": "2026-03-26T00:00:00.000Z",
  "msg": "Received GitHub webhook",
  "event": "installation",
  "deliveryId": "12345678-aaaa-bbbb-cccc-1234567890ab",
  "action": "created",
  "installationId": 42,
  "repositoryFullName": "octo/example"
}
```

## GitHub App の作成手順

1. GitHub の `Settings > Developer settings > GitHub Apps` で新しい GitHub App を作成します。
2. `Webhook URL` にはローカルへ転送できる URL を設定します。開発中は `smee.io`、`ngrok`、`localtunnel` などを使い、最終的に `/webhooks/github` へ転送してください。
3. `Webhook secret` には `.env` の `GITHUB_WEBHOOK_SECRET` と同じ値を設定します。
4. 必要な webhook event を購読します。受信確認だけなら `Installation` や `Issues` など任意の単一イベントで十分です。
5. App を作成後、対象のアカウントまたはリポジトリへインストールします。

## smee.io を使う例

1. `https://smee.io` でチャンネルを作成します。
2. GitHub App の `Webhook URL` に発行された URL を設定します。
3. 別ターミナルで転送クライアントを起動します。

```bash
npx smee-client --url YOUR_SMEE_URL --path /webhooks/github --port 3000
```

4. `npm run dev` でローカルサーバーを起動します。
5. GitHub App の `Advanced` から `Redeliver` を実行するか、イベントを発生させてログを確認します。

## 実装内容

- `X-Hub-Signature-256` を使った webhook 署名検証
- `event` `deliveryId` `action` `installationId` `repositoryFullName` の構造化ログ出力
- 不正署名は `401`
- ヘッダー不足や JSON 不正は `400`
