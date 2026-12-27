# 未保存の入力とサインアウト

Aspire と Chromium で e2e/session-guard.spec.ts の 7 件を実行した。個人設定で週開始を変更し、メニュー、ブラウザーの戻る、再読み込み、サインアウトを中止した場合は入力が残る。変更がない場合と保存後は確認されない。

工程・案件・WBS・マスタは入力後にタブを閉じて、ブラウザーの終了確認を取り消すと下書きが残る。サインアウトが完了すると別タブを含めてサインインに戻り、サインインするまで直接 URL を開き直しても業務画面に入れない。

日本語の 1024 × 768 と 1440 × 840、英語のダークテーマ、キーボードでのメニュー操作を確認した。サインアウト失敗と異なる利用者への切り替えは API を差し替えた自動テストで確認した。

![account-menu](images/account-menu.png)

![unsaved-settings](images/unsaved-settings.png)

![account-dark](images/account-dark.png)

![signed-out](images/signed-out.png)
