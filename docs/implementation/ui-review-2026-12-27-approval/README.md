# 日程変更の承認競合（#228）

1024×768 の Chromium で引渡しの移動を申請し、工程名を変更してから承認する。申請当時の工程名を含むエラーと、差し戻しボタンが同時に見えることを `e2e/approval-conflict.spec.ts` で確認した。

![approval-conflict](images/approval-conflict.png)

## 対象外の変更を確認する設定

Chromium の 1024 × 768 で、引渡しの日程を申請し、別の工程「組立」を編集した。「注意を表示して再確認」に設定すると、警告、案件版、差し戻しと再確認の操作が同時に見える。再確認後の承認まで確認した。

![approval-revision](images/approval-revision.png)
