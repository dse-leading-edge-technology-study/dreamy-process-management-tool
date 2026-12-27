# 工程の全件選択と変更方式

Aspire と Chromium の日本語表示で e2e/select-all-processes.spec.ts を実行した。1440 × 840 で初回に表示される 60 件と一致する 186 件を区別でき、一覧の上から全件を指定できる。一括変更で「属性変更」が初期表示され、対象の長い一覧は内部でスクロールできる。1024 × 768 で日程変更案の初期値が日数指定になることも確認した。

検索を「作業 2-1」にすると 6 件だけが全選択の対象になる。途中で件数やカーソルが不整合になる場合と操作を取り消した場合は自動テストで確認した。

![select-matches](images/select-matches.png)

![bulk-matches](images/bulk-matches.png)

## 一部を選択したままの表示切り替え

1 件選択時の「表示」メニューを 1440px と 1024px で確認しました。背後の全件選択ボタンにクリックを奪われることなく、左右分割、上下分割に移動できます。選択件数と切り替え後の選択表示を確認し、Escape でもメニューを閉じられることを確認しました。

![selected-view-1440](images/selected-view-1440.png)

![selected-view-1024](images/selected-view-1024.png)
