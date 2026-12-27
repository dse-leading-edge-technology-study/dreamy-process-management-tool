export const namespace = 'recovery'
export const ja = {
  projects: {
    menu: '{{project}}のその他の操作',
    select: '一覧から{{project}}を1件選択してください。',
    remove: '選択した{{project}}を削除',
    deleted: '削除済みの{{project}}を表示',
    name: '{{project}}番号・{{project}}名',
    confirmDelete: '{{project}}の削除を確認',
    confirmRestore: '{{project}}の復元を確認',
    impact: '工程 {{processCount}}件、WBSタスク {{taskCount}}件',
    deleteNote:
      '{{project}}と工程を削除済みにします。WBSを含む関連情報は{{project}}を復元すると再び表示されます。',
    restoreNote:
      '{{project}}と一緒に削除した工程を復元します。それ以前に削除した工程は削除済みのままです。',
  },
  wbs: {
    menu: 'タスクのその他の操作',
    select: '一覧からタスクを1件選択してください。',
    remove: '選択したタスクを削除',
    deleted: '削除済みのタスクを表示',
    name: 'タスク番号・タスク名',
    confirmDelete: 'タスクの削除を確認',
    confirmRestore: 'タスクの復元を確認',
    impact:
      '下位タスク {{taskCount}}件、関連工程 {{processCount}}件、後続タスク {{dependentCount}}件',
    deleteNote:
      'タスクを削除済みにします。削除済みのタスクの一覧から復元できます。',
    restoreNote: 'このタスクをWBSに戻します。',
  },
  blocked: {
    'project-has-processes':
      '工程がある{{project}}は削除できません。管理者が版方針で{{project}}と工程の一括削除を許可できます。',
    'duplicate-process-code':
      '別の{{project}}で工程番号「{{code}}」が使われています。重複を解消してから復元してください。',
    'has-children': '下位タスクを先に移動または削除してください。',
    'in-use': '関連工程や後続タスクとの関連付けを先に解除してください。',
    'missing-task-reference': '親タスクと先行タスクを先に復元してください。',
  },
  restore: '復元',
  remove: '削除',
  action: '操作',
  time: '削除日時',
  search: '番号・名称で検索',
  restored: '{{name}}を復元しました。',
  empty: '該当する削除済みの項目はありません。',
  conflict:
    '情報が変更されました。一覧を更新し、対象と件数を再度確認してください。',
  failed: '処理が完了したか確認できませんでした。一覧を更新してください。',
}
export const en: typeof ja = {
  projects: {
    menu: 'More {{project}} actions',
    select: 'Select one {{project}} in the list.',
    remove: 'Delete selected {{project}}',
    deleted: 'Show deleted {{projects}}',
    name: '{{Project}} number and name',
    confirmDelete: 'Confirm {{project}} deletion',
    confirmRestore: 'Confirm {{project}} restoration',
    impact: 'Processes ({{processCount}}), WBS tasks ({{taskCount}})',
    deleteNote:
      'The {{project}} and its processes will be marked as deleted. Restoring the {{project}} will make related records, including WBS tasks, visible again.',
    restoreNote:
      'Only processes deleted with this {{project}} will be restored. Earlier deletions will be preserved.',
  },
  wbs: {
    menu: 'More task actions',
    select: 'Select one task in the list.',
    remove: 'Delete selected task',
    deleted: 'Show deleted tasks',
    name: 'Task number and name',
    confirmDelete: 'Confirm task deletion',
    confirmRestore: 'Confirm task restoration',
    impact:
      'Subtasks ({{taskCount}}), linked processes ({{processCount}}), successors ({{dependentCount}})',
    deleteNote:
      'The task will be marked as deleted. You can restore it from the deleted tasks list.',
    restoreNote: 'This task will return to the WBS.',
  },
  blocked: {
    'project-has-processes':
      'This {{project}} has processes. An administrator can allow deleting them together in the version policy.',
    'duplicate-process-code':
      'Process code “{{code}}” is in use in another {{project}}. Resolve the duplicate before restoring.',
    'has-children': 'Move or delete the subtasks first.',
    'in-use': 'Remove links to processes and successor tasks first.',
    'missing-task-reference':
      'Restore the parent task and predecessor tasks first.',
  },
  restore: 'Restore',
  remove: 'Delete',
  action: 'Action',
  time: 'Deleted at',
  search: 'Find by number or name',
  restored: 'Restored {{name}}.',
  empty: 'No matching deleted records.',
  conflict:
    'The data has changed. Refresh the list and check the item and counts again.',
  failed: 'The result could not be verified. Refresh the list.',
}
