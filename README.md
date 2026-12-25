# 工程管理ワークスペース

## 概要

React と Vite による工程管理フロントエンドです。プロジェクト、WBS、工程一覧・ガント、工程生成、負荷、警告、取込・出力、承認、版比較、管理、個人設定を扱います。

API クライアントは HTTP とブラウザ内に保存するスタブを切り替えられます。業務バックエンド、DB、本番認証、外部接続は後続の実装対象です。

## 構成

| 場所                  | 内容                                                       |
| --------------------- | ---------------------------------------------------------- |
| `src/Web`             | React、TypeScript、Vite、共通 UI、ページ、API クライアント |
| `src/AppHost`         | ローカルの API と Web の起動                               |
| `src/Api`             | API の最小構成                                             |
| `src/ServiceDefaults` | ヘルスチェックとテレメトリの共通設定                       |
| `docs`                | 仕様、基本設計、画面と操作の対応表                         |

デザインと共通部品の方針は [DESIGN.md](src/Web/DESIGN.md)、元の仕様は [仕様書一覧](docs/specifications/process-management/index.md)、画面操作は [画面設計](docs/external-design/process-management/screens/SCR-001-workspace.md) を参照してください。

[UI 操作検査・修正記録（2026年12月24日）](docs/implementation/ui-review-2026-12-24/README.md) に、再現手順、修正前後の画面と検証結果をまとめています。

## API の切り替え

Web の `VITE_API_MODE` を `stub` または `http` に設定します。リポジトリの `.env` は `stub` を初期値としています。変更する場合は `src/Web/.env.local` または起動環境で指定します。スタブはブラウザ内の IndexedDB を使い、再読み込み後も変更を保持します。HTTP で通信に失敗しても、スタブには切り替わりません。

HTTP の業務 API はまだ実装されていません。スタブの承認、権限、検査状態は画面の動作確認に用いるもので、本番の認証・認可・ファイル検査を代替しません。

## 開発

Node.js、npm、.NET 10 SDK と Aspire を使用します。Web の依存関係は `src/Web` で `npm ci` により復元します。ローカルの画面確認はリポジトリルートから Aspire を通じて API と Web を起動します。

### Windows（PowerShell）

```powershell
dotnet tool restore
Set-Location src\Web
npm ci
Set-Location ..\..
dotnet aspire run --apphost .\src\AppHost\AppHost.csproj --isolated
```

### macOS・Linux（bash / zsh）

リポジトリルートで実行します。

```bash
dotnet tool restore
cd src/Web
npm ci
cd ../..
dotnet aspire run --apphost ./src/AppHost/AppHost.csproj --isolated
```

Web の URL は Aspire の出力またはダッシュボードで確認してください。ポートは作業ツリーごとに分離されます。HTTP モードの `/api` は AppHost が設定する `API_BASE_URL` を Vite のプロキシ先に使います。

## 表示設定

個人設定から日本語・英語、タイムゾーン、日付・時刻・数値の表示形式、週開始曜日、ライト・ダーク・システムのテーマを変更できます。日付のみの工程期間はタイムゾーン変換せず、日時だけを指定したタイムゾーンで表示します。

## 確認

Web の型検査、lint、テスト、ビルドと、.NET ソリューションのビルド・テストを実行します。主要なページ間操作は Playwright でも確認します。テスト用データの初期化や失敗シナリオは、製品画面の操作として公開しません。

### Windows（PowerShell）

```powershell
dotnet build ProcessManagement.slnx --configuration Release
dotnet test ProcessManagement.slnx --configuration Release
Set-Location src\Web
npm run typecheck
npm run format
npm run lint
npm test
npm run test:coverage
npm run build
```

### macOS・Linux（bash / zsh）

リポジトリルートで実行します。

```bash
dotnet build ProcessManagement.slnx --configuration Release
dotnet test ProcessManagement.slnx --configuration Release
cd src/Web
npm run typecheck
npm run format
npm run lint
npm test
npm run test:coverage
npm run build
```

### Playwright

Playwright の自動テストは、起動済みの Web URL を指定して実行します。

`src/Web` で実行します。初回は Chromium をインストールします。

Windows（PowerShell）:

```powershell
npx playwright install chromium
$env:PLAYWRIGHT_BASE_URL = 'Aspire が表示した Web URL'
npx playwright test
```

macOS・Linux（bash / zsh）:

```bash
npx playwright install chromium
export PLAYWRIGHT_BASE_URL='Aspire が表示した Web URL'
npx playwright test
```
