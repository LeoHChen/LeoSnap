#!/bin/sh
set -eu

cd "$(dirname "$0")/.."
repo_dir=$PWD
plugin_dir=$repo_dir/plugins/leosnap
version=$(node -p 'require("./plugins/leosnap/plugin.json").version')
plugin_archive=leosnap-agent-v$version.zip
skill_archive=leosnap-skill-v$version.zip
staging_dir=$(mktemp -d)
trap 'rm -rf "$staging_dir"' EXIT

mkdir -p "$staging_dir/plugin" "$repo_dir/dist"
cp "$repo_dir/LICENSE" "$staging_dir/plugin/"
cp -R "$plugin_dir/plugin.json" "$plugin_dir/.claude-plugin" "$plugin_dir/assets" \
  "$plugin_dir/skills" "$staging_dir/plugin/"

(
  cd "$staging_dir/plugin"
  zip -q -r "$staging_dir/$plugin_archive" LICENSE plugin.json .claude-plugin assets skills -x '*/.DS_Store'
)
(
  cd "$plugin_dir/skills"
  zip -q -r "$staging_dir/$skill_archive" full-page-screenshot -x '*/.DS_Store'
)

mv "$staging_dir/$plugin_archive" "$staging_dir/$skill_archive" "$repo_dir/dist/"
printf '%s\n' "dist/$plugin_archive" "dist/$skill_archive"
