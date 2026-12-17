# 検証の手順

## 概要

UI の変更を PR にする前の検証手順。DOM があるかどうかだけを確かめる試験では、表示の崩れ、文字の切れ、二重スクロールを見落とす。実ブラウザーで、決まった画面幅と表示言語・テーマで確認する。検証の考え方は [DESIGN.md](../../../../src/Web/DESIGN.md) の「6. 検証と未決条件」に従う。

| 段階 | 内容 |
| --- | --- |
| 静的検査 | `npm run format`、`npm run lint`、`npm run typecheck` |
| 単体試験 | `npm test`（Vitest） |
| ビルド | `npm run build` |
| 画面確認 | `aspire run` で起動し、実ブラウザーで確認する |
| E2E | Playwright（`src\Web\e2e`） |

---

## 1. コマンド

`src\Web` で次を実行し、すべて成功させる。

```powershell
npm run format
npm run lint
npm run typecheck
npm test
npm run build
```

## 2. 画面の確認

- Api や Web を単体で起動せず、リポジトリのルートで `aspire run` を実行して全体を起動する（aspire-run-manual-testing スキル）。
- 次の条件で、変更した画面を確認する。
  - 1440×749（基準の画面幅）と 1024×768（最小の画面幅）
  - ライトテーマとダークテーマ
  - 日本語と英語
  - データが空、少ない、多い、名前が長い場合
  - 取得中、失敗、権限なし、保存の失敗
- スクリーンショットは e2e-test スキルの手順で `screenshots/` 配下の日付付きフォルダーに保存し、PR に添付する。

## 3. 自動試験の書き方

- 見た目の回帰試験は、jsdom ではなく実ブラウザーで、要素の位置や大きさ、重なり、スクロールの有無を測る（[PR #110](https://github.com/dse-leading-edge-technology-study/dreamy-process-management-tool/pull/110#discussion_r4820254388)）。
- 仮想化した表では、対象の行を表示範囲までスクロールしてから操作する。要素はロールとアクセシブルな名前で選ぶ（[PR #137](https://github.com/dse-leading-edge-technology-study/dreamy-process-management-tool/pull/137#discussion_r4822833909)）。
- 正常系に加え、条件付きの操作、失敗時の表示、権限による制御を試験する。UI で操作を隠すだけでなく、API の権限も確認する（[PR #134](https://github.com/dse-leading-edge-technology-study/dreamy-process-management-tool/pull/134#discussion_r4822569363)）。
- 修正した不具合には、修正前に失敗する試験を加える。

## 4. セルフレビュー

差分と関連する呼び出し元を、[PR レビュー指摘チェックリスト](../../../../docs/implementation/pr-review-checklist.md)と、このスキルの各参照ファイルの「確認項目」に照らして確認する。

## 5. 確認項目

- [ ] `src\Web` のコマンドがすべて成功したか。
- [ ] 2 つの画面幅、2 つのテーマ、2 つの言語で、変更した画面を実ブラウザーで確認したか。
- [ ] 空・失敗・権限なし・長い名前の場合を確認したか。
- [ ] 見た目の試験が実ブラウザーで寸法や重なりを測っているか。
- [ ] スクリーンショットを PR に添付したか。
