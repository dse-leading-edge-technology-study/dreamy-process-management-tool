# 工程一覧の表示列で Excel を出力する

Aspire と Chromium で e2e/process-view-export.spec.ts を実行した。1440 × 840 で「作業 2-1」の 6 件を工程番号の降順にし、進捗の代わりに計画工数を選んだ。取得した Excel の見出しと全 36 セルを一覧と照合した。取込・出力でも同じ条件になり、1024 × 768 で出力条件と出力開始ボタンを確認できる。

検索を解除した場合は未読込分を含む 186 件が出力される。状態を完了に絞ると同じ検索語の 2 件だけになる。案件を変えたときや概要を経由したときは元の一覧の条件を使わない。

![filtered-list](images/filtered-list.png)

![view-export](images/view-export.png)

![inherited-view](images/inherited-view.png)
