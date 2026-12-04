# 汎用工程管理システム 仕様書一覧

## 概要

| 項目 | 内容 |
| --- | --- |
| 対象システム | 汎用工程管理システム |
| 対象 ID | 共通・FNC-001〜FNC-012 |
| 状態 | 草案 |
| 根拠資料 | [要求仕様書](../../request-specification/汎用工程管理システム_要求仕様書_v0.1.md)、作成時の利用者回答、[未決事項 回答リスト](./未決事項_回答リスト.md) |
| 内容 | 共通仕様と 12 機能の文書一覧、ID 台帳、受入条件との対応、未決事項 |

工程・属性、WBS、工程生成、検索、日程・ガント、資源負荷、警告、Excel・文書、権限、データ連携、多言語、版管理を対象とする。対象外と外部システムとの責任境界は [共通仕様書](./common.md#1-目的と対象範囲) に定める。設計の草案は [基本設計書](../../external-design/process-management/index.md)、画面の画像と操作・入力条件は [画面イメージ・操作仕様](../../external-design/process-management/screens/workspace-visual-guide.md) を参照。

## 1. 文書一覧と機能 ID 台帳

各 ID は有効だが、内容は草案である。廃止した ID と後継 ID はない。

| ID | 文書・機能 | 定義元 | 状態 | 後継 ID |
| --- | --- | --- | --- | --- |
| 共通 | 共通仕様 | [共通仕様書](./common.md) | 草案 | — |
| FNC-001 | 工程・属性管理 | [機能仕様書][f01] | 有効・草案 | — |
| FNC-002 | 案件・WBS 管理 | [機能仕様書][f02] | 有効・草案 | — |
| FNC-003 | 工程生成・テンプレート管理 | [機能仕様書][f03] | 有効・草案 | — |
| FNC-004 | 工程検索・表示設定 | [機能仕様書][f04] | 有効・草案 | — |
| FNC-005 | 日程計画・ガントチャート | [機能仕様書][f05] | 有効・草案 | — |
| FNC-006 | 資源・カレンダー・負荷管理 | [機能仕様書][f06] | 有効・草案 | — |
| FNC-007 | 警告・通知 | [機能仕様書][f07] | 有効・草案 | — |
| FNC-008 | Excel 入出力・文書連携 | [機能仕様書][f08] | 有効・草案 | — |
| FNC-009 | 権限・承認管理 | [機能仕様書][f09] | 有効・草案 | — |
| FNC-010 | 外部データ連携 | [機能仕様書][f10] | 有効・草案 | — |
| FNC-011 | 多言語・地域対応 | [機能仕様書][f11] | 有効・草案 | — |
| FNC-012 | 版管理・変更履歴 | [機能仕様書][f12] | 有効・草案 | — |

## 2. 要件 ID 台帳と受入条件の対応

以下は定義元を指す索引であり、要件の本文は各仕様書に記載する。状態が「有効」の ID はすべて草案に属し、後継 ID はない。設計への割当は [要件・設計・受入条件の対応表](../../external-design/process-management/traceability.md) を参照。

### 2.1 機能要件

| ID | 名称 | 定義元 | 状態 | 後継 ID | 受入条件 |
| --- | --- | --- | --- | --- | --- |
| REQ-001 | 工程階層 | [FNC-001][r01] | 有効 | — | [AC-001][a01] |
| REQ-002 | 工程間の関係 | [FNC-001][r01] | 有効 | — | [AC-002][a01] |
| REQ-003 | 可変属性 | [FNC-001][r01] | 有効 | — | [AC-003][a01] |
| REQ-004 | 属性共有 | [FNC-001][r01] | 有効 | — | [AC-004][a01] |
| REQ-005 | 工程の登録・編集・削除・復元 | [FNC-001][r01] | 有効 | — | [AC-005][a01] |
| REQ-006 | 工程複製 | [FNC-001][r01] | 有効 | — | [AC-006][a01] |
| REQ-007 | 工程一括編集 | [FNC-001][r01] | 有効 | — | [AC-007][a01] |
| REQ-008 | 設計・製造の管理方式 | [FNC-001][r01] | 有効 | — | [AC-008][a01] |
| REQ-009 | 工程データの検査 | [FNC-001][r01] | 有効 | — | [AC-009][a01] |
| REQ-010 | 案件管理 | [FNC-002][r02] | 有効 | — | [AC-010][a02] |
| REQ-011 | WBS 表示 | [FNC-002][r02] | 有効 | — | [AC-011][a02] |
| REQ-012 | 簡易スケジュール | [FNC-002][r02] | 有効 | — | [AC-012][a02] |
| REQ-013 | マイルストーン・ゲート | [FNC-002][r02] | 有効 | — | [AC-013][a02] |
| REQ-014 | 進捗サマリー | [FNC-002][r02] | 有効 | — | [AC-014][a02] |
| REQ-015 | 課題・リスク・決定事項 | [FNC-002][r02] | 有効 | — | [AC-015][a02] |
| REQ-016 | 進捗更新と根拠 | [FNC-002][r02] | 有効 | — | [AC-016][a02] |
| REQ-017 | 条件による工程生成 | [FNC-003][r03] | 有効 | — | [AC-017][a03] |
| REQ-018 | 外部値による初期化 | [FNC-003][r03] | 有効 | — | [AC-018][a03] |
| REQ-019 | テンプレート版管理 | [FNC-003][r03] | 有効 | — | [AC-019][a03] |
| REQ-020 | 再生成・差分適用 | [FNC-003][r03] | 有効 | — | [AC-020][a03] |
| REQ-021 | 生成パターン | [FNC-003][r03] | 有効 | — | [AC-021][a03] |
| REQ-022 | 工数配分 | [FNC-003][r03] | 有効 | — | [AC-022][a03] |
| REQ-023 | 係数計算 | [FNC-003][r03] | 有効 | — | [AC-023][a03] |
| REQ-024 | 生成ルールの再利用 | [FNC-003][r03] | 有効 | — | [AC-024][a03] |
| REQ-025 | 式検証・試算 | [FNC-003][r03] | 有効 | — | [AC-025][a03] |
| REQ-026 | 列別検索 | [FNC-004][r04] | 有効 | — | [AC-026][a04] |
| REQ-027 | 一覧のソート | [FNC-004][r04] | 有効 | — | [AC-027][a04] |
| REQ-028 | 利用者別ビュー | [FNC-004][r04] | 有効 | — | [AC-028][a04] |
| REQ-029 | 工程種別アイコン | [FNC-004][r04] | 有効 | — | [AC-029][a04] |
| REQ-030 | 大量データの一覧表示 | [FNC-004][r04] | 有効 | — | [AC-030][a04] |
| REQ-031 | ガントの基本表示 | [FNC-005][r05] | 有効 | — | [AC-031][a05] |
| REQ-032 | ガントからの日程変更 | [FNC-005][r05] | 有効 | — | [AC-032][a05] |
| REQ-033 | 複数工程の移動 | [FNC-005][r05] | 有効 | — | [AC-033][a05] |
| REQ-034 | 依存関係 | [FNC-005][r05] | 有効 | — | [AC-034][a05] |
| REQ-035 | ガントバーの色 | [FNC-005][r05] | 有効 | — | [AC-035][a05] |
| REQ-036 | 工数の表示・集計 | [FNC-005][r05] | 有効 | — | [AC-036][a05] |
| REQ-037 | 基準版との比較 | [FNC-005][r05] | 有効 | — | [AC-037][a05] |
| REQ-038 | 日程計算 | [FNC-005][r05] | 有効 | — | [AC-038][a05] |
| REQ-039 | 日程案の比較 | [FNC-005][r05] | 有効 | — | [AC-039][a05] |
| REQ-040 | 資源階層 | [FNC-006][r06] | 有効 | — | [AC-040][a06] |
| REQ-041 | 標準能力 | [FNC-006][r06] | 有効 | — | [AC-041][a06] |
| REQ-042 | 日別カレンダー | [FNC-006][r06] | 有効 | — | [AC-042][a06] |
| REQ-043 | 工程への資源割当 | [FNC-006][r06] | 有効 | — | [AC-043][a06] |
| REQ-044 | 負荷の表示 | [FNC-006][r06] | 有効 | — | [AC-044][a06] |
| REQ-045 | 負荷内訳の展開 | [FNC-006][r06] | 有効 | — | [AC-045][a06] |
| REQ-046 | 警告規則 | [FNC-007][r07] | 有効 | — | [AC-046][a07] |
| REQ-047 | 通知・再送 | [FNC-007][r07] | 有効 | — | [AC-047][a07] |
| REQ-048 | 警告検索・状態 | [FNC-007][r07] | 有効 | — | [AC-048][a07] |
| REQ-049 | Excel 出力 | [FNC-008][r08] | 有効 | — | [AC-049][a08] |
| REQ-050 | Excel 取込 | [FNC-008][r08] | 有効 | — | [AC-050][a08] |
| REQ-051 | 文書紐付け | [FNC-008][r08] | 有効 | — | [AC-051][a08] |
| REQ-052 | 基本ロール | [FNC-009][r09] | 有効 | — | [AC-052][a09] |
| REQ-053 | データ範囲権限 | [FNC-009][r09] | 有効 | — | [AC-053][a09] |
| REQ-054 | マスタ権限・承認 | [FNC-009][r09] | 有効 | — | [AC-054][a09] |
| REQ-055 | 連携の接続方式 | [FNC-010][r10] | 有効 | — | [AC-055][a10] |
| REQ-056 | DB 連携 | [FNC-010][r10] | 有効 | — | [AC-056][a10] |
| REQ-057 | ファイル連携 | [FNC-010][r10] | 有効 | — | [AC-057][a10] |
| REQ-058 | マッピング・変換 | [FNC-010][r10] | 有効 | — | [AC-058][a10] |
| REQ-059 | 連携ジョブ実行 | [FNC-010][r10] | 有効 | — | [AC-059][a10] |
| REQ-060 | 連携エラー・再処理 | [FNC-010][r10] | 有効 | — | [AC-060][a10] |
| REQ-061 | データ来歴 | [FNC-010][r10] | 有効 | — | [AC-061][a10] |
| REQ-062 | 表示言語の切替 | [FNC-011][r11] | 有効 | — | [AC-062][a11] |
| REQ-063 | 業務データの翻訳 | [FNC-011][r11] | 有効 | — | [AC-063][a11] |
| REQ-064 | 地域書式 | [FNC-011][r11] | 有効 | — | [AC-064][a11] |
| REQ-065 | Unicode・検索 | [FNC-011][r11] | 有効 | — | [AC-065][a11] |
| REQ-066 | Excel・通知の言語 | [FNC-011][r11] | 有効 | — | [AC-066][a11] |
| REQ-067 | 差分版管理 | [FNC-012][r12] | 有効 | — | [AC-067][a12] |
| REQ-068 | 版の差分比較 | [FNC-012][r12] | 有効 | — | [AC-068][a12] |
| REQ-069 | 過去版への復元 | [FNC-012][r12] | 有効 | — | [AC-069][a12] |
| REQ-070 | 基準版・タグ | [FNC-012][r12] | 有効 | — | [AC-070][a12] |
| REQ-071 | 変更履歴・論理削除 | [FNC-012][r12] | 有効 | — | [AC-071][a12] |
| REQ-072 | 利用画面 | [共通仕様][common-features] | 有効 | — | [AC-086][common-acceptance] |
| REQ-073 | 作業のまとまりの呼び方 | [FNC-011][r11] | 有効 | — | [AC-088][a11] |
| REQ-074 | 案件の属性 | [FNC-002][r02] | 有効 | — | [AC-089][a02] |

### 2.2 業務ルール

| ID | 名称 | 定義元 | 状態 | 後継 ID | 受入条件 |
| --- | --- | --- | --- | --- | --- |
| BR-001 | 承認 | [共通仕様][common-rules] | 有効 | — | [AC-007][a01]、[AC-032][a05]、[AC-050][a08]、[AC-054][a09]、[AC-069][a12] |
| BR-002 | 権限とデータ範囲 | [共通仕様][common-rules] | 有効 | — | [AC-052][a09]、[AC-053][a09]、[AC-054][a09] |
| BR-003 | データの正本 | [共通仕様][common-rules] | 有効 | — | [AC-085][common-acceptance] |
| BR-004 | 論理削除と履歴 | [共通仕様][common-rules] | 有効 | — | [AC-005][a01]、[AC-071][a12] |
| BR-005 | 工程の階層上限 | [FNC-001][b01] | 有効 | — | [AC-001][a01]、[AC-021][a03] |
| BR-006 | 共通属性 | [FNC-001][b01] | 有効 | — | [AC-004][a01] |
| BR-007 | 進捗率の加重平均 | [FNC-002][b02] | 有効 | — | [AC-014][a02] |
| BR-008 | 公開済み版の使用 | [FNC-003][b03] | 有効 | — | [AC-019][a03]、[AC-025][a03] |
| BR-009 | 工数の配分 | [FNC-003][b03] | 有効 | — | [AC-022][a03] |
| BR-010 | 期間と休日補正 | [FNC-005][b05] | 有効 | — | [AC-038][a05] |
| BR-011 | 親日程の集約 | [FNC-005][b05] | 有効 | — | [AC-033][a05]、[AC-038][a05] |
| BR-012 | 実績の保護 | [FNC-005][b05] | 有効 | — | [AC-033][a05] |
| BR-013 | 依存関係の再計算 | [FNC-005][b05] | 有効 | — | [AC-034][a05]、[AC-038][a05] |
| BR-014 | バー色の優先順位 | [FNC-005][b05] | 有効 | — | [AC-035][a05] |
| BR-015 | 負荷率と表示色 | [FNC-006][b06] | 有効 | — | [AC-044][a06] |
| BR-016 | 警告状態 | [FNC-007][b07] | 有効 | — | [AC-048][a07] |
| BR-017 | Excel 取込手順 | [FNC-008][b08] | 有効 | — | [AC-050][a08] |
| BR-018 | 連携の重複防止 | [FNC-010][b10] | 有効 | — | [AC-056][a10]、[AC-059][a10] |
| BR-019 | 言語・地域の切替 | [FNC-011][b11] | 有効 | — | [AC-063][a11]、[AC-064][a11] |
| BR-020 | 過去版からの復元 | [FNC-012][b12] | 有効 | — | [AC-069][a12] |
| BR-021 | 呼び方の設定範囲 | [FNC-011][b11] | 有効 | — | [AC-088][a11] |
| BR-022 | 案件の属性の工程へのコピー | [FNC-002][b02] | 有効 | — | [AC-089][a02] |

### 2.3 データ要件

| ID | 名称 | 定義元 | 状態 | 後継 ID | 受入条件 |
| --- | --- | --- | --- | --- | --- |
| DAT-001 | 工程と属性 | [FNC-001][d01] | 有効 | — | [AC-001][a01]、[AC-003][a01] |
| DAT-002 | 案件と WBS | [FNC-002][d02] | 有効 | — | [AC-010][a02]、[AC-011][a02] |
| DAT-003 | テンプレートと生成ログ | [FNC-003][d03] | 有効 | — | [AC-017][a03]、[AC-018][a03] |
| DAT-004 | 利用者別ビュー | [FNC-004][d04] | 有効 | — | [AC-028][a04] |
| DAT-005 | 日程と日程案 | [FNC-005][d05] | 有効 | — | [AC-038][a05]、[AC-039][a05] |
| DAT-006 | 資源・能力・割当 | [FNC-006][d06] | 有効 | — | [AC-040][a06]、[AC-043][a06] |
| DAT-007 | 警告と通知 | [FNC-007][d07] | 有効 | — | [AC-047][a07] |
| DAT-008 | Excel と文書情報 | [FNC-008][d08] | 有効 | — | [AC-049][a08]、[AC-051][a08]、[AC-066][a11] |
| DAT-009 | 権限と承認情報 | [FNC-009][d09] | 有効 | — | [AC-052][a09]、[AC-054][a09] |
| DAT-010 | 連携設定と来歴 | [FNC-010][d10] | 有効 | — | [AC-058][a10]、[AC-061][a10] |
| DAT-011 | 翻訳と地域設定 | [FNC-011][d11] | 有効 | — | [AC-063][a11]、[AC-065][a11]、[AC-088][a11] |
| DAT-012 | 変更セットと版 | [FNC-012][d12] | 有効 | — | [AC-067][a12] |
| DAT-013 | 既存データの全件移行 | [共通仕様](./common.md#DAT-013) | 有効 | — | [AC-087](./common.md#AC-087) |

### 2.4 非機能要件・制約

| ID | 名称 | 定義元 | 状態 | 後継 ID | 受入条件 |
| --- | --- | --- | --- | --- | --- |
| NFR-001 | 検索性能 | [共通仕様][common-nfr] | 有効 | — | [AC-072][common-acceptance] |
| NFR-002 | ガント性能 | [共通仕様][common-nfr] | 有効 | — | [AC-072][common-acceptance] |
| NFR-003 | 同時利用の想定 | [共通仕様][common-nfr] | 有効 | — | [AC-072][common-acceptance] |
| NFR-004 | 可用性 | [共通仕様][common-nfr] | 有効 | — | [AC-073][common-acceptance] |
| NFR-005 | 更新競合 | [共通仕様][common-nfr] | 有効 | — | [AC-074][common-acceptance] |
| NFR-006 | バックアップ | [共通仕様][common-nfr] | 有効 | — | [AC-075][common-acceptance] |
| NFR-007 | 復旧 | [共通仕様][common-nfr] | 有効 | — | [AC-075][common-acceptance] |
| NFR-008 | セキュリティ | [共通仕様][common-nfr] | 有効 | — | [AC-076][common-acceptance] |
| NFR-009 | 添付ファイルの安全性 | [共通仕様][common-nfr] | 有効 | — | [AC-077][common-acceptance] |
| NFR-010 | Excel の安全性 | [共通仕様][common-nfr] | 有効 | — | [AC-077][common-acceptance] |
| NFR-011 | アクセシビリティ | [共通仕様][common-nfr] | 有効 | — | [AC-078][common-acceptance] |
| NFR-012 | 設定による変更 | [共通仕様][common-nfr] | 有効 | — | [AC-079][common-acceptance] |
| NFR-013 | 運用監視 | [共通仕様][common-nfr] | 有効 | — | [AC-080][common-acceptance] |
| NFR-014 | 保持期間 | [共通仕様][common-nfr] | 有効 | — | [AC-081][common-acceptance] |
| NFR-015 | 版の再構成性能 | [共通仕様][common-nfr] | 有効 | — | [AC-082][common-acceptance] |
| NFR-016 | 翻訳漏れ | [共通仕様][common-nfr] | 有効 | — | [AC-083][common-acceptance] |
| NFR-017 | 連携可用性 | [共通仕様][common-nfr] | 有効 | — | [AC-084][common-acceptance] |
| CON-001 | 可変属性の構成 | [共通仕様][common-constraints] | 有効 | — | [AC-003][a01] |
| CON-002 | 連携アダプタ・暗号化 | [共通仕様][common-constraints] | 有効 | — | [AC-055][a10] |
| CON-003 | 認証方式 | [共通仕様][common-constraints] | 有効 | — | [AC-076][common-acceptance] |
| CON-004 | 日時の保存と表示 | [共通仕様][common-constraints] | 有効 | — | [AC-038][a05]、[AC-064][a11] |

## 3. 受入条件 ID 台帳

各受入条件の前提、操作、期待結果と確認方法は定義元を参照する。すべて有効・草案であり、後継 ID はない。

| ID | 名称 | 定義元 | 状態 | 後継 ID |
| --- | --- | --- | --- | --- |
| AC-001 | 階層と上限 | [FNC-001][a01] | 有効 | — |
| AC-002 | 工程間の関係 | [FNC-001][a01] | 有効 | — |
| AC-003 | 可変属性 | [FNC-001][a01] | 有効 | — |
| AC-004 | 属性共有 | [FNC-001][a01] | 有効 | — |
| AC-005 | 工程の操作 | [FNC-001][a01] | 有効 | — |
| AC-006 | 工程複製 | [FNC-001][a01] | 有効 | — |
| AC-007 | 一括編集 | [FNC-001][a01] | 有効 | — |
| AC-008 | 管理方式 | [FNC-001][a01] | 有効 | — |
| AC-009 | データ検査 | [FNC-001][a01] | 有効 | — |
| AC-010 | 案件 | [FNC-002][a02] | 有効 | — |
| AC-011 | WBS 番号 | [FNC-002][a02] | 有効 | — |
| AC-012 | 簡易計画 | [FNC-002][a02] | 有効 | — |
| AC-013 | マイルストーン | [FNC-002][a02] | 有効 | — |
| AC-014 | 進捗率とサマリー | [FNC-002][a02] | 有効 | — |
| AC-015 | 課題の期限 | [FNC-002][a02] | 有効 | — |
| AC-016 | 進捗更新の根拠 | [FNC-002][a02] | 有効 | — |
| AC-017 | 条件による生成 | [FNC-003][a03] | 有効 | — |
| AC-018 | 外部値による初期化 | [FNC-003][a03] | 有効 | — |
| AC-019 | テンプレート版 | [FNC-003][a03] | 有効 | — |
| AC-020 | 再生成 | [FNC-003][a03] | 有効 | — |
| AC-021 | 子工程の生成 | [FNC-003][a03] | 有効 | — |
| AC-022 | 工数配分 | [FNC-003][a03] | 有効 | — |
| AC-023 | 係数計算 | [FNC-003][a03] | 有効 | — |
| AC-024 | 生成ルール | [FNC-003][a03] | 有効 | — |
| AC-025 | 試算と公開 | [FNC-003][a03] | 有効 | — |
| AC-026 | 条件検索 | [FNC-004][a04] | 有効 | — |
| AC-027 | ソート | [FNC-004][a04] | 有効 | — |
| AC-028 | ビュー保存 | [FNC-004][a04] | 有効 | — |
| AC-029 | アイコン | [FNC-004][a04] | 有効 | — |
| AC-030 | 大量データ表示 | [FNC-004][a04] | 有効 | — |
| AC-031 | ガント表示 | [FNC-005][a05] | 有効 | — |
| AC-032 | ガントの日程変更 | [FNC-005][a05] | 有効 | — |
| AC-033 | 複数工程移動 | [FNC-005][a05] | 有効 | — |
| AC-034 | 依存関係 | [FNC-005][a05] | 有効 | — |
| AC-035 | バー色 | [FNC-005][a05] | 有効 | — |
| AC-036 | 工数表示 | [FNC-005][a05] | 有効 | — |
| AC-037 | 基準版比較 | [FNC-005][a05] | 有効 | — |
| AC-038 | 日程計算 | [FNC-005][a05] | 有効 | — |
| AC-039 | 日程案比較 | [FNC-005][a05] | 有効 | — |
| AC-040 | 資源階層 | [FNC-006][a06] | 有効 | — |
| AC-041 | 標準能力 | [FNC-006][a06] | 有効 | — |
| AC-042 | 日別カレンダー | [FNC-006][a06] | 有効 | — |
| AC-043 | 資源割当 | [FNC-006][a06] | 有効 | — |
| AC-044 | 負荷率 | [FNC-006][a06] | 有効 | — |
| AC-045 | 負荷内訳 | [FNC-006][a06] | 有効 | — |
| AC-046 | 警告判定 | [FNC-007][a07] | 有効 | — |
| AC-047 | 通知再送 | [FNC-007][a07] | 有効 | — |
| AC-048 | 警告状態 | [FNC-007][a07] | 有効 | — |
| AC-049 | Excel 出力 | [FNC-008][a08] | 有効 | — |
| AC-050 | Excel 取込 | [FNC-008][a08] | 有効 | — |
| AC-051 | 文書紐付け | [FNC-008][a08] | 有効 | — |
| AC-052 | ロール | [FNC-009][a09] | 有効 | — |
| AC-053 | データ範囲 | [FNC-009][a09] | 有効 | — |
| AC-054 | マスタ権限・承認 | [FNC-009][a09] | 有効 | — |
| AC-055 | 接続方式 | [FNC-010][a10] | 有効 | — |
| AC-056 | DB 差分連携 | [FNC-010][a10] | 有効 | — |
| AC-057 | ファイル形式 | [FNC-010][a10] | 有効 | — |
| AC-058 | 変換設定 | [FNC-010][a10] | 有効 | — |
| AC-059 | 二重実行防止 | [FNC-010][a10] | 有効 | — |
| AC-060 | エラー行の再処理 | [FNC-010][a10] | 有効 | — |
| AC-061 | データ来歴 | [FNC-010][a10] | 有効 | — |
| AC-062 | 表示言語 | [FNC-011][a11] | 有効 | — |
| AC-063 | 業務データ翻訳 | [FNC-011][a11] | 有効 | — |
| AC-064 | 地域書式 | [FNC-011][a11] | 有効 | — |
| AC-065 | Unicode と検索 | [FNC-011][a11] | 有効 | — |
| AC-066 | Excel・通知の言語 | [FNC-011][a11] | 有効 | — |
| AC-067 | 任意版の再構成 | [FNC-012][a12] | 有効 | — |
| AC-068 | 版の差分 | [FNC-012][a12] | 有効 | — |
| AC-069 | 過去版の復元 | [FNC-012][a12] | 有効 | — |
| AC-070 | 基準版 | [FNC-012][a12] | 有効 | — |
| AC-071 | 履歴と論理削除 | [FNC-012][a12] | 有効 | — |
| AC-072 | 検索・ガント性能 | [共通仕様][common-acceptance] | 有効 | — |
| AC-073 | 稼働率 | [共通仕様][common-acceptance] | 有効 | — |
| AC-074 | 更新競合 | [共通仕様][common-acceptance] | 有効 | — |
| AC-075 | バックアップ・復旧 | [共通仕様][common-acceptance] | 有効 | — |
| AC-076 | 認証・セキュリティ | [共通仕様][common-acceptance] | 有効 | — |
| AC-077 | ファイル・Excel の安全性 | [共通仕様][common-acceptance] | 有効 | — |
| AC-078 | アクセシビリティ | [共通仕様][common-acceptance] | 有効 | — |
| AC-079 | 設定による変更 | [共通仕様][common-acceptance] | 有効 | — |
| AC-080 | 運用監視 | [共通仕様][common-acceptance] | 有効 | — |
| AC-081 | 保持期間 | [共通仕様][common-acceptance] | 有効 | — |
| AC-082 | 版の再構成性能 | [共通仕様][common-acceptance] | 有効 | — |
| AC-083 | 翻訳漏れ | [共通仕様][common-acceptance] | 有効 | — |
| AC-084 | 連携障害 | [共通仕様][common-acceptance] | 有効 | — |
| AC-085 | データの正本 | [共通仕様][common-acceptance] | 有効 | — |
| AC-086 | 利用画面 | [共通仕様][common-acceptance] | 有効 | — |
| AC-087 | 既存データ移行の照合 | [共通仕様](./common.md#AC-087) | 有効 | — |
| AC-088 | 呼び方の設定 | [FNC-011][a11] | 有効 | — |
| AC-089 | 案件の属性 | [FNC-002][a02] | 有効 | — |

## 4. 未決事項台帳

決定内容・根拠と残る確認事項は、共通仕様書の各項目を参照する。

| ID | 名称 | 定義元 | 状態 | 後継 ID |
| --- | --- | --- | --- | --- |
| Q-001 | 連携先と更新範囲 | [共通仕様](./common.md#Q-001) | 解決 | — |
| Q-002 | 承認者と例外 | [共通仕様](./common.md#Q-002) | 解決 | — |
| Q-003 | 進捗率の集計条件 | [共通仕様](./common.md#Q-003) | 解決 | — |
| Q-004 | 工程種別と階層上限 | [共通仕様](./common.md#Q-004) | 解決 | — |
| Q-005 | 日付・日時と休日 | [共通仕様](./common.md#Q-005) | 解決 | — |
| Q-006 | 能力単位と負荷計算 | [共通仕様](./common.md#Q-006) | 解決 | — |
| Q-007 | 親日程の初期方式 | [共通仕様](./common.md#Q-007) | 解決 | — |
| Q-008 | 依存工程への反映 | [共通仕様](./common.md#Q-008) | 解決 | — |
| Q-009 | 文書の保存・参照先 | [共通仕様](./common.md#Q-009) | 解決 | — |
| Q-010 | 警告と通知の運用 | [共通仕様](./common.md#Q-010) | 解決 | — |
| Q-011 | 性能の測定条件 | [共通仕様](./common.md#Q-011) | 解決 | — |
| Q-012 | 保持期間と差分保存 | [共通仕様](./common.md#Q-012) | 解決 | — |
| Q-013 | 版の確定・復元範囲 | [共通仕様](./common.md#Q-013) | 解決 | — |
| Q-014 | 翻訳の運用 | [共通仕様](./common.md#Q-014) | 解決 | — |
| Q-015 | 工程と WBS の対応 | [共通仕様](./common.md#Q-015) | 解決 | — |
| Q-016 | 工数配分の標準 | [共通仕様](./common.md#Q-016) | 解決 | — |
| Q-017 | 日程案の管理 | [共通仕様](./common.md#Q-017) | 解決 | — |
| Q-018 | 可用性と復旧の条件 | [共通仕様](./common.md#Q-018) | 解決 | — |
| Q-019 | ロールの初期権限 | [共通仕様](./common.md#Q-019) | 解決 | — |
| Q-020 | 出力規模と更新競合 | [共通仕様](./common.md#Q-020) | 解決 | — |
| Q-021 | 利用環境と判定基準 | [共通仕様](./common.md#Q-021) | 解決 | — |
| Q-022 | タイムアウトと再試行 | [共通仕様](./common.md#Q-022) | 解決 | — |
| Q-023 | 段階導入と見積 | [共通仕様](./common.md#Q-023) | 解決 | — |
| Q-024 | 属性の検索可否 | [共通仕様](./common.md#Q-024) | 解決 | — |
| Q-025 | 既存データの移行 | [共通仕様](./common.md#Q-025) | 解決 | — |
| Q-026 | Phase 3 までの外部連携の暫定運用 | [共通仕様](./common.md#Q-026) | 解決 | — |
| Q-027 | 外部チャネルの通知再送条件 | [共通仕様](./common.md#Q-027) | 解決 | — |

[common-features]: ./common.md#41-機能一覧
[common-rules]: ./common.md#3-共通業務ルール
[common-nfr]: ./common.md#5-共通非機能要件
[common-constraints]: ./common.md#6-制約と依存
[common-acceptance]: ./common.md#8-共通受入条件
[f01]: ./features/FNC-001-process-management.md
[f02]: ./features/FNC-002-project-wbs.md
[f03]: ./features/FNC-003-process-generation.md
[f04]: ./features/FNC-004-search-views.md
[f05]: ./features/FNC-005-scheduling-gantt.md
[f06]: ./features/FNC-006-resources-capacity.md
[f07]: ./features/FNC-007-alerts-notifications.md
[f08]: ./features/FNC-008-excel-documents.md
[f09]: ./features/FNC-009-authorization-approval.md
[f10]: ./features/FNC-010-data-integration.md
[f11]: ./features/FNC-011-localization.md
[f12]: ./features/FNC-012-version-history.md
[r01]: ./features/FNC-001-process-management.md#4-機能要件
[r02]: ./features/FNC-002-project-wbs.md#4-機能要件
[r03]: ./features/FNC-003-process-generation.md#4-機能要件
[r04]: ./features/FNC-004-search-views.md#3-機能要件
[r05]: ./features/FNC-005-scheduling-gantt.md#4-機能要件
[r06]: ./features/FNC-006-resources-capacity.md#4-機能要件
[r07]: ./features/FNC-007-alerts-notifications.md#4-機能要件
[r08]: ./features/FNC-008-excel-documents.md#4-機能要件
[r09]: ./features/FNC-009-authorization-approval.md#3-機能要件
[r10]: ./features/FNC-010-data-integration.md#4-機能要件
[r11]: ./features/FNC-011-localization.md#4-機能要件
[r12]: ./features/FNC-012-version-history.md#4-機能要件
[a01]: ./features/FNC-001-process-management.md#5-受入条件
[a02]: ./features/FNC-002-project-wbs.md#5-受入条件
[a03]: ./features/FNC-003-process-generation.md#5-受入条件
[a04]: ./features/FNC-004-search-views.md#4-受入条件
[a05]: ./features/FNC-005-scheduling-gantt.md#5-受入条件
[a06]: ./features/FNC-006-resources-capacity.md#5-受入条件
[a07]: ./features/FNC-007-alerts-notifications.md#5-受入条件
[a08]: ./features/FNC-008-excel-documents.md#5-受入条件
[a09]: ./features/FNC-009-authorization-approval.md#4-受入条件
[a10]: ./features/FNC-010-data-integration.md#5-受入条件
[a11]: ./features/FNC-011-localization.md#5-受入条件
[a12]: ./features/FNC-012-version-history.md#5-受入条件
[b01]: ./features/FNC-001-process-management.md#2-業務ルール
[b02]: ./features/FNC-002-project-wbs.md#2-業務ルール
[b03]: ./features/FNC-003-process-generation.md#2-業務ルール
[b05]: ./features/FNC-005-scheduling-gantt.md#2-業務ルール
[b06]: ./features/FNC-006-resources-capacity.md#2-業務ルール
[b07]: ./features/FNC-007-alerts-notifications.md#2-業務ルール
[b08]: ./features/FNC-008-excel-documents.md#2-業務ルール
[b10]: ./features/FNC-010-data-integration.md#2-業務ルール
[b11]: ./features/FNC-011-localization.md#2-業務ルール
[b12]: ./features/FNC-012-version-history.md#2-業務ルール
[d01]: ./features/FNC-001-process-management.md#3-データ要件
[d02]: ./features/FNC-002-project-wbs.md#3-データ要件
[d03]: ./features/FNC-003-process-generation.md#3-データ要件
[d04]: ./features/FNC-004-search-views.md#2-データ要件
[d05]: ./features/FNC-005-scheduling-gantt.md#3-データ要件
[d06]: ./features/FNC-006-resources-capacity.md#3-データ要件
[d07]: ./features/FNC-007-alerts-notifications.md#3-データ要件
[d08]: ./features/FNC-008-excel-documents.md#3-データ要件
[d09]: ./features/FNC-009-authorization-approval.md#2-データ要件
[d10]: ./features/FNC-010-data-integration.md#3-データ要件
[d11]: ./features/FNC-011-localization.md#3-データ要件
[d12]: ./features/FNC-012-version-history.md#3-データ要件
