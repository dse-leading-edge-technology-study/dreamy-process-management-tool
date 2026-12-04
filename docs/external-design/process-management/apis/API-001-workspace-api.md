# API-001 工程管理 API 外部設計書

<a name="API-001"></a>

## 概要

| 項目 | 内容 |
| --- | --- |
| 対象 ID | API-001 |
| 状態 | 草案 |
| 根拠 | [仕様書一覧](../../../specifications/process-management/index.md) |

SPA 向け HTTP 契約を示す。外部公開アダプタは [連携設計](../integrations/IF-001-data-exchange.md)。

<a name="operations"></a>

## 1. 操作群

共通ベースは `/api/v1`、`{p}` は案件の固定 ID。JSON を基本とし、ファイル本体の送受信はファイル用エンドポイントに分ける。認証・データ範囲は [共通設計](../common.md#authorization)。

| 操作 | パス案 | 入出力・結果 |
| --- | --- | --- |
| 案件・工程・WBS | `GET /projects`, `GET /projects/{p}/summary`, `GET /projects/{p}/wbs`, `POST /projects/{p}/process-search`, `GET/PATCH /projects/{p}/processes/{id}` | 型付きフィルタ、ソート、カーソル、必要列。更新は版トークン必須。工程追加・削除・復元は対象リソースまたはコマンドとして提供。 |
| 表示設定・地域 | `GET/PUT /me/preferences`, `GET/POST /me/views`, `PATCH /me/views/{id}` | 利用者自身の表示設定・ビュー。所有者やゲスト範囲をリクエストで上書きできない。 |
| 呼び方 | `GET /terminology`, `PUT /admin/terminology` | 会社全体の呼び方（`ja.project`、`en.project`、`en.projects`）と `version`。取得は認証済みの全利用者、更新は管理者だけ（それ以外は `403`）。更新は取得した版を `If-Match` に渡し、不一致は `412`。値の検証は FNC-011 の BR-021 に従い、違反は `422`（`invalid-terminology`）。 |
| 計画・負荷 | `GET /projects/{p}/gantt`, `GET /projects/{p}/capacity` | 表示期間、表示単位、対象・階層、基準版。結果は対象行、関連情報、計算・更新時点、カーソル。 |
| 候補・承認 | `POST /projects/{p}/change-previews`, `POST /projects/{p}/change-sets`, `POST /change-sets/{id}/decisions` | 操作種別・基準版を指定し、差分・警告・除外を受け取る。確定または申請にプレビュー ID を渡す。承認／差し戻しは理由と対象版を送る。 |
| 警告・版・管理 | `GET /alerts`, `POST /alerts/{id}/transitions`, `GET /projects/{p}/versions`, `POST /projects/{p}/version-comparisons`, `/admin/...` | 警告一覧と更新、任意 2 版の差分、設定種別ごとの取得・編集・公開申請。 |
| Excel・文書・連携管理 | `POST /imports`, `POST /exports`, `GET /jobs/{id}`, `POST /jobs/{id}/retries`, `POST /projects/{p}/attachments`, `GET /attachments/{id}/content`, `/admin/integrations/...` | 取込、出力、再処理、添付、連携定義。非同期開始は `202` と状態 URL、ダウンロードは対象を再認可し検査済みだけ返す。 |

## 2. 契約とエラー

| フィールド・条件 | 契約案 |
| --- | --- |
| `id`, `projectId`, `previewId` | 文字列、固定 ID。参照先の存在と権限は別判定し、未共有の場合は存在を開示しない。 |
| `items`, `nextCursor` | 一覧と不透明カーソル。末尾の `nextCursor` は `null`。条件変更時は新規検索。 |
| `If-Match` / 版 | 取得時の ETag を直接更新に渡す。不足は `428`、不一致は `412`。申請全体の基準版が古い場合は `409` とし、変更は反映しない。 |
| `Idempotency-Key` | 変更セット、ジョブ登録、再処理などの重複防止。主体・操作・対象と本文指紋で識別し、同じキーで内容が異なる場合は `409`。保持期間は未決。 |
| 属性定義 `target`, `copyToProcess` | 属性マスタの定義ごとの対象（`project`／`process`、省略時は `process`）と、案件の属性を工程作成時に同じ ID・同じ型の工程属性へコピーするか（省略時は `true`）。案件のメタデータは対象 `project`、工程のメタデータは対象 `process` の公開済み属性だけを `attributes` に返し、案件・工程の `attributes` は対応する対象の定義で再検証する（違反は `422`）。 |
| 検証・失敗 | 形式不正 `400`、業務検証 `422`、未認証 `401`、権限不足 `403`、存在非公開の対象 `404`、一時障害 `503`。Problem Details に機械可読コード、項目エラー、相関 ID。秘密や権限外データは返さない。 |

例: `GET /api/v1/jobs/job-demo-01` は `200` と `{"id":"job-demo-01","status":"running"}`。基準版衝突は `409` と `{"title":"変更元の版が更新されています","status":409,"code":"stale-change-set"}` を返し、再プレビューへ案内する。項目の完全なスキーマと互換性ルールは OpenAPI 作成時に確定し、公開後は既存クライアントの必須項目や意味を同一バージョンで変更しない。

<a name="screen-review"></a>

## 3. 画面レビュー反映時の呼出方針

| 画面操作 | 契約への影響 |
| --- | --- |
| 横断ガント・WBS ガント | 横断表示は選択案件のガント取得を同一表示期間で行い、取得ごとに認可する案。案件別の既存パスは維持する。WBS ガントは WBS タスクの予定期間を使い、詳細工程のガント取得では代用しない。 |
| 行内編集と日程操作 | 日程への影響がない許可項目の直接更新は案件内の工程更新と版トークンを使う。日程の変更はプレビュー・変更セットに渡し、工程更新で迂回しない。受付成功時の画面復帰だけを変更し、承認・競合・再送の契約は維持する。 |
| 表示設定・個人情報 | 画面内の表示切替だけでは工程・警告ルール・帳票条件を書き換えない。本人の設定、写真、作業履歴、追加指標で新たに必要になるデータ契約は Q-033・Q-034 の決定後に定義し、既存レスポンスの必須項目を変更しない。 |
