# All server functions in one container (nebius/README.md). Build it from the root of the repository:
#   docker build -f nebius/Dockerfile -t industrybridge-agents .
FROM denoland/deno:2.9.10
WORKDIR /app
COPY supabase/functions supabase/functions
COPY nebius/server.ts nebius/server.ts
# Fetch what the functions import now, so that the container needs no package server when it starts.
RUN deno cache --no-lock nebius/server.ts supabase/functions/*/index.ts && chown -R deno:deno /app /deno-dir
USER deno
ENV PORT=8080
EXPOSE 8080
# It may use the network and read its settings and its own code. It cannot write files or start programs.
CMD ["run", "--cached-only", "--no-lock", "--no-prompt", "--allow-net", "--allow-env", "--allow-sys", "--allow-read=/app,/deno-dir", "nebius/server.ts"]
