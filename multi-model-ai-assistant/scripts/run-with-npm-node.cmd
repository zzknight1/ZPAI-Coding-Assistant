@echo off
setlocal

set "NODE_EXE=%npm_node_execpath%"

if not defined NODE_EXE (
  if defined npm_execpath (
    set "NODE_EXE=%npm_execpath:\node_modules\npm\bin\npm-cli.js=\node.exe%"
  )
)

if not defined NODE_EXE (
  echo Unable to resolve Node executable from npm environment.
  exit /b 1
)

"%NODE_EXE%" %*
