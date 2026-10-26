#!/usr/bin/env bash
# Generate every missing enemy sprite; klein sometimes aborts ComfyUI after ~20 jobs (CUDA), so restart and resume.
cd "$(dirname "$0")"
PY=/d/ai-game/_tools/ComfyUI/ComfyUI_windows_portable/python_embeded/python.exe
for attempt in 1 2 3 4 5 6; do
  todo=$(for i in $($PY gen_enemies.py list); do ls raw/${i}_k_*.png >/dev/null 2>&1 || echo $i; done | tr '\n' ' ')
  [ -z "$todo" ] && { echo "all done"; exit 0; }
  echo "attempt $attempt: $(echo $todo | wc -w) left"
  if ! curl -s -m 3 127.0.0.1:8188/system_stats >/dev/null; then
    powershell.exe -NoProfile -Command "Start-Process -FilePath 'D:\ai-game\_tools\ComfyUI\ComfyUI_windows_portable\python_embeded\python.exe' -ArgumentList '-s','ComfyUI/main.py','--windows-standalone-build','--listen','127.0.0.1','--port','8188','--reserve-vram','1.0' -WorkingDirectory 'D:\ai-game\_tools\ComfyUI\ComfyUI_windows_portable' -RedirectStandardOutput 'D:\ai-game\_tools\ComfyUI\server.log' -RedirectStandardError 'D:\ai-game\_tools\ComfyUI\server.err.log' -WindowStyle Hidden"
    until curl -s -m 3 127.0.0.1:8188/system_stats >/dev/null; do sleep 3; done
  fi
  $PY gen_enemies.py $todo >> gen3.log 2>&1
  sleep 5
done
