# 汎用工程管理システム 基本設計書

## 概要

対象 ID: 共通・対象別設計。状態: 草案。根拠は [汎用工程管理システム仕様書](../../specifications/process-management/index.md)。仕様に定義された 12 機能を対象とし、外部から見える動作、Azure 配置、ソフトウェア境界、ローカル検証方針を示す。実装・Azure 環境構築・本番切替は含まない。

## 1. 文書・適用一覧

| 種別 | 状態・適用理由 | 設計書 |
| --- | --- | --- |
| 共通 | 草案。権限、入出力規約、状態・例外、移行を共通化 | [共通外部設計](common.md) |
| 画面 | 草案。第12回レビュー要望 UI-01〜UI-18 を反映 | [工程管理ワークスペース](screens/SCR-001-workspace.md)、[画面イメージ・操作仕様](screens/workspace-visual-guide.md)、[レビュー要望の対応](screens/SCR-001-workspace.md#review-coverage) |
| 帳票 | 草案。サマリー PDF/Excel、工程一覧、版比較 Excel | [プロジェクト・工程出力](reports/RPT-001-project-output.md) |
| API | 草案。React SPA から検索、更新、承認、ジョブを操作 | [工程管理 API](apis/API-001-workspace-api.md) |
| 外部連携 | 草案。Excel、文書、双方向データ連携 | [データ・ファイル連携](integrations/IF-001-data-exchange.md) |
| バッチ | 草案。大量出力、再計算、通知、定期連携、スナップショット | [バックグラウンド処理](batches/BAT-001-background-jobs.md) |
| アーキテクチャ | 草案。Azure PaaS、ソフトウェア構成、データ、ローカル・CI | [クラウド](../../architecture/process-management/cloud.md)、[ソフトウェア・データ](../../architecture/process-management/software.md) |

PLC 制御、秒単位の機械実績収集、外部システムの正本置換は仕様により対象外。既存システムの全件データ移行は対象とするが、列マッピングと切替詳細は移行設計に委ねる。

## 2. 機能構成と導入順

| 機能 | 設計の主な参照箇所 | 段階 |
| --- | --- | --- |
| FNC-001・FNC-002・FNC-004 | 工程、WBS、検索、会議サマリー | Phase 1 基盤 |
| FNC-003・FNC-005 | 工程生成、基本ガント、依存連動、日程案 | Phase 1 基本ガント、Phase 2 配分・係数と依存連動、Phase 3 差分再生成・日程案比較 |
| FNC-006・FNC-007 | 資源・負荷、警告センター | Phase 2 |
| FNC-008・FNC-010 | Excel 入出力・文書、外部コネクタ | Phase 1〜2 は Excel 暫定運用、Phase 3 に双方向自動連携・文書連携 |
| FNC-009・FNC-011・FNC-012 | 権限・承認、日英表示、履歴と版 | Phase 1 に基盤・差分履歴、Phase 3 に復元 |

性能・データ権限制御は初期段階から設計し、性能の最適化で権限や確定データの整合性を緩めない。

## ID 台帳

| ID | 名称 | 定義元 | 状態 | 後継 ID |
| --- | --- | --- | --- | --- |
| SCR-001 | 工程管理ワークスペース | [定義](screens/SCR-001-workspace.md#SCR-001) | 有効 | — |
| RPT-001 | プロジェクト・工程出力 | [定義](reports/RPT-001-project-output.md#RPT-001) | 有効 | — |
| API-001 | 工程管理 API | [定義](apis/API-001-workspace-api.md#API-001) | 有効 | — |
| IF-001 | データ・ファイル連携 | [定義](integrations/IF-001-data-exchange.md#IF-001) | 有効 | — |
| BAT-001 | バックグラウンド処理 | [定義](batches/BAT-001-background-jobs.md#BAT-001) | 有効 | — |
| Q-028 | Azure サイズ・費用 | [定義](common.md#Q-028) | 未回答 | — |
| Q-029 | ゲスト権限と失効 | [定義](common.md#Q-029) | 未回答 | — |
| Q-030 | 災害復旧の対象範囲 | [定義](common.md#Q-030) | 未回答 | — |
| Q-031 | 個別の外部契約と移行 | [定義](common.md#Q-031) | 未回答 | — |
| Q-032 | ファイル・操作上限と保持 | [定義](common.md#Q-032) | 未回答 | — |
| Q-033 | プロフィール取得・表示設定の保存 | [定義](common.md#Q-033) | 未回答 | — |
| Q-034 | サマリー指標と作業履歴 | [定義](common.md#Q-034) | 未回答 | — |
| Q-035 | ガントと行内編集の適用範囲 | [定義](common.md#Q-035) | 未回答 | — |

<a name="open-questions"></a>

## 未決事項一覧

[共通外部設計の未決事項](common.md#decisions) を参照。

## 要件対応表

個別の [要件・設計・受入条件の対応表](traceability.md) を参照。割当は基本設計の対応先を示し、実装や受入試験の完了を意味しない。
