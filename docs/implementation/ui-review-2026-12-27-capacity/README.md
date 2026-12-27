# 負荷の寄与工程（#202）

Chromium 1440×700 で案件2の2026年11月16日の作業班2を選び、寄与工程を開く。案件名と工程番号が1行に収まり、計画工数に対する寄与分が8時間と分かる。検証は `e2e/capacity.spec.ts` で行った。

![capacity-contribution](images/capacity-contribution.png)

## 集計方法の選択（#235・#236）

負荷方針で初期値の「末端工程のみ」「入力済みの分を集計し、未入力を表示」を確認した。下位工程に割当がない親も含め、合計を不明にする設定を下書き保存し、画面を開き直して選択が残ることを確認した。

![capacity-policy](images/capacity-policy.png)
