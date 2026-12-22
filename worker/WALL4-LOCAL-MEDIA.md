# Wall4 local media prerequisite

The Wall4 Worker and its test use a local default media file at `worker/wall4.mp4`. This repository intentionally does not publish the deployment video. Supply your approved H.264 MP4 locally before building the Worker or running the wall tests. Keep the operator's file outside version control.

For a self-contained, synthetic 20-second test placeholder, run `python worker/build-wall4-placeholder.py` with FFmpeg on PATH. It will not overwrite an existing file. This is a test asset, not production media or deployment instructions.
