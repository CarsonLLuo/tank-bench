# 被测 Agent 的运行镜像：版本与第一轮实验（本机）一致
FROM node:24.20.0-bookworm
RUN apt-get update \
 && apt-get install -y --no-install-recommends ripgrep jq \
 && rm -rf /var/lib/apt/lists/*
RUN npm install -g --no-fund --no-audit \
    @earendil-works/pi-coding-agent@1.10.0 \
    @deepseek-ai/dsh@0.3.0-rc.4 \
    @openai/codex@0.177.4
WORKDIR /workspace
