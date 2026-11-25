# 汎用工程管理システム クラウド基本設計

## 概要

状態: 草案。対象は [共通仕様書](../../specifications/process-management/common.md) の Azure 本番構成、環境分離・復旧・監視。利用者との確認結果は、インターネット利用可、Japan East を第一候補、自社が招待した取引先は許可案件のみ共同利用。以下は構成案であり、サービス契約、SKU、クォータは未確定。

## 1. Azure 構成案

```mermaid
flowchart LR
    U["社員・招待した取引先"] -->|HTTPS| GW["Application Gateway v2 / WAF"]
    U <-->|OIDC| ID["Microsoft Entra ID / B2B"]
    subgraph REGION["Japan East 候補"]
        GW -->|HTTPS / Private Endpoint| WEB["App Service: SPA + ASP.NET Core API"]
        WK["App Service: 常駐ジョブ専用ホスト"]
        WEB -->|VNet 統合| VN["VNet / Private DNS"]
        WK -->|VNet 統合| VN
        VN --> DB["Azure Database for PostgreSQL Flexible Server"]
        VN --> BL["Azure Blob Storage"]
        VN --> KV["Azure Key Vault"]
        BL --> SC["Defender for Storage: アップロード時検査"]
        WEB --> MON["Azure Monitor / Application Insights"]
        WK --> MON
    end
    VN -->|許可済み経路・段階導入| EXT["基幹・PDM・通知先"]
```

| 区分 | 構成案と選定理由 |
| --- | --- |
| 公開入口 | Application Gateway WAF v2 が唯一の公開入口。HTTPS を終端し、App Service まで再暗号化。App Service は Private Endpoint で受信し、公開アクセスを無効化。バックエンドのホスト名・証明書と転送ヘッダーの信頼境界を設定する。WAF の本番ルールは実サイズの Excel・添付を含めて検証する。 |
| Web 配信 | React + Vite のビルド成果物と ASP.NET Core API を同一 App Service で配信。SPA と API を同一オリジンにして、CORS 運用と独立した配備先を増やさない。`/api` と静的資産には SPA フォールバックを適用しない。 |
| 非同期実行 | 同一リリースの .NET Worker を別 App Service の連続 WebJob に配置し、Always On を利用。負荷・リリース時の Web 影響を分離するため本番は別プランを基本案とする。Worker に業務用受信口を設けない。状態・排他・再試行は PostgreSQL に永続化する。 |
| ネットワーク | ゲートウェイ、App Service の送信 VNet 統合、Private Endpoint、PostgreSQL の委任サブネットを役割ごとに分離。DB はプライベートアクセス構成、Blob・Key Vault は Private Endpoint と Private DNS。外部送信は経路と接続先を許可制とし、社内接続が必要なら既存 VPN/閉域網への経路と名前解決を個別設計する。 |
| ID と秘密 | アプリと Worker に別のマネージド ID を割り当てる。Azure リソースは RBAC、DB の実行主体とマイグレーション主体は別権限。外部接続などの秘密は Key Vault に置き、設定テーブルには参照名のみ。 |
| 添付 | Blob は非公開。検査待ちの領域と利用可能な領域を分離し、Defender の検査結果をオブジェクト版と照合。未検査・不明・検査失敗・感染は公開しない。配信は API の対象案件の再認可を経由する。スキャン結果伝達方式とスキャン上限は採用前に検証。 |
| 環境 | 開発・検証・本番は DB、Blob、Key Vault、ID、監視先を分離。本番データをローカルに持ち出さない。IaC は Bicep を候補とし、実装段階でレビュー・差分確認を行う。 |

## 2. 認証・認可

自社の Entra ワークフォーステナントで B2B ゲストを招待する。アプリはリソーステナントを発行元とする OIDC ログインを用い、無制限のマルチテナント登録やセルフサインアップは行わない。ブラウザ用セッションはサーバー管理とし、Secure / HttpOnly Cookie、状態変更の CSRF 対策、スケールアウト時に必要な Data Protection キー共有を設計する。Cookie の有効期間はゲスト失効要件と合わせる。外部システム用 API は Phase 3 に対話利用と分離したアプリ認証・権限で提供する。

認証成功はデータへのアクセスを意味しない。アプリ側は発行元テナントと安定したオブジェクト ID で利用者を特定し、取引先は明示的な案件所属、操作権限、公開範囲をすべて満たす場合のみ許可する。共有解除後は検索、集計、ガント、履歴、通知、非同期出力、ダウンロードでも再認可する。[共通外部設計](../../external-design/process-management/common.md#authorization) を参照。

<a name="operations"></a>

## 3. 運用・復旧・受入

| 項目 | 設計と検証 |
| --- | --- |
| 可用性 | 平日 8〜20 時の月次 99.5% が目標。周知済み計画停止は除外。入口から認証後の読取までの疎通と利用不可時間を記録。Web は複数インスタンスとゾーン冗長を候補とし、DB の HA は見積・復旧試験と合わせて判断する。 |
| バックアップ・災害 | DB の PITR、Blob のバージョン管理／論理削除・バックアップ、設定の IaC と外部設定の保全を併用する。論理データ保持とバックアップ保持は別。仕様の日次フル＋継続ログ想定はサービスの復旧点・復旧方法との対応を試験し、不足時は追加バックアップを設計する。リージョン障害を含むかは未決。含める場合は別リージョンの復旧構成とデータ所在を確認しない限り目標達成とはしない。 |
| 復旧手順 | 書込み・送信を停止し、DB・添付・設定の復元点を選ぶ。Blob の版と DB の参照を照合し、ジョブと外部書き戻しの実績を突合して重複を防ぐ。権限・主要画面・更新を確認後に再開。年 1 回、RPO 1 時間／検知から再開まで RTO 4 時間を訓練で測定する。 |
| 監視 | 全経路に相関 ID、ジョブには実行 ID を付与。Azure Monitor で API 異常、ジョブ失敗・最古滞留、通知滞留、負荷計算遅延、DB 接続・容量を監視する。監査データは業務記録として DB に保存し、障害解析用のテレメトリとは分離。通知先・閾値は運用設計で確定する。 |
| 性能 | 工程 100 万件・200 同時セッションで検索 p95 3 秒、過去版は案件あたり 10 秒を測定する。検索、ガント操作、添付、Excel 出力の業務混在を再現し、Web と Worker の CPU・DB 接続上限やクエリを計測して SKU を選ぶ。 |
| 配備 | CI でアプリとマイグレーション資材を版固定。非公開ネットワークに到達する配備経路から一度だけ DB 変更を適用。ステージングで OIDC・Private DNS・添付検査・ゲスト越境拒否を確認して切替。DB 互換がある版のみアプリを先に戻せる。 |

SKU、Japan East での利用可否・ゾーン対応、クォータ、月額費用、復旧範囲、外部経路は [未決事項](../../external-design/process-management/index.md#open-questions) を参照。PaaS の SLA は業務可用性の実測に代わるものではない。

## 4. 参考資料

- [Azure App Service のゾーン冗長ベースライン](https://learn.microsoft.com/azure/architecture/web-apps/app-service/architectures/baseline-zone-redundant)
- [Microsoft Entra B2B コラボレーション](https://learn.microsoft.com/entra/external-id/what-is-b2b)
- [PostgreSQL Flexible Server のネットワーク](https://learn.microsoft.com/azure/postgresql/flexible-server/concepts-networking-private)
- [Defender for Storage のアップロード時スキャン](https://learn.microsoft.com/azure/defender-for-cloud/on-upload-malware-scanning)
