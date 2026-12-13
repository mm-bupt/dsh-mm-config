![Config documents synced to a cloud repo on GitHub or Gitee, with snapshots flowing both ways](preview.svg)

## Version tags

Every successful sync tags the cloud commit with a git tag (`dsh-mm-config/<branch>/v<UTC time>`) and records it. List versions with `git tag -l 'dsh-mm-config/*'` and compare two with `git diff <tagA> <tagB>`; "Synced version" in the overview shows the version local config currently matches.

## Smart merge

When both local and cloud changed, click Smart merge: the plugin opens a workspace-less Creator session and hands the assistant both config paths. After merging, the assistant calls this plugin's `dsh_mm_config_merge_apply` to commit (no push) and asks whether to sync; only after your approval does it call `dsh_mm_config_merge_sync` to push and write the merged result back locally. Both tools exist only in that merge session.
