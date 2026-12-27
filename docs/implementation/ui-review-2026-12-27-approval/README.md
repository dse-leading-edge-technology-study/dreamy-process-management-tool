# 日程変更の承認競合（#228）

1024×768 の Chromium で引渡しの移動を申請し、工程名を変更してから承認する。申請当時の工程名を含むエラーと、差し戻しボタンが同時に見えることを `e2e/approval-conflict.spec.ts` で確認した。

![approval-conflict](images/approval-conflict.png)
