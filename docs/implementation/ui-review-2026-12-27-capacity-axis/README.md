# 負荷グラフの縦軸

Chromium で 100 案件を使い、1 日の有効工数がともに 8 時間の資源を比較しました。作業班 1 は 2 時間、作業班 2 は 96 件 × 0.5 時間で計 48 時間です。いずれも同じデータで、棒の塗りが連続する高さを計測しました。

| 設定 | 作業班 1 の棒 | 作業班 1 の目盛り | 作業班 2 の目盛り |
| --- | ---: | --- | --- |
| 資源ごと（初期値） | 11 px | 0〜10 h | 0〜60 h |
| 全資源で共通 | 1 px | 0〜60 h | 0〜60 h |

日本語の 1440 × 749 で、設定を保存して再読み込みしても選択が残り、共通軸で作業班 1 に絞ると棒が再び 8 px 以上になることを確認しました。英語の 1024 × 768 では、ダークテーマの両方の負荷率グラフで 100% の目安が見え、目盛りの上限がそれぞれ 100%、600% となっています。

`src/Web/e2e/capacity-axis.spec.ts` で再現できます。

![capacity-axis-resource](images/capacity-axis-resource.png)

![capacity-axis-setting](images/capacity-axis-setting.png)

![capacity-axis-shared](images/capacity-axis-shared.png)

![capacity-axis-ratio-en](images/capacity-axis-ratio-en.png)
