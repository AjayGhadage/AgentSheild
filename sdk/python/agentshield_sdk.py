"""AgentShield AI — Python SDK for External Agents (LangChain, LangGraph, CrewAI, custom)."""
import json
import urllib.request
from typing import Any, Dict, Optional


class AgentShieldClient:
    def __init__(self, api_key: str, base_url: str = "http://localhost:5000/api/v1"):
        if not api_key:
            raise ValueError("AgentShieldClient requires an agent API key (ask_...)")
        self.api_key = api_key
        self.base_url = base_url.rstrip("/")

    def _post(self, path: str, payload: Dict[str, Any]) -> Dict[str, Any]:
        req = urllib.request.Request(
            f"{self.base_url}/gateway{path}",
            data=json.dumps(payload).encode("utf-8"),
            headers={
                "Content-Type": "application/json",
                "X-AgentShield-Key": self.api_key,
            },
            method="POST",
        )
        try:
            with urllib.request.urlopen(req, timeout=15) as resp:
                return json.loads(resp.read().decode("utf-8"))
        except urllib.error.HTTPError as e:
            return json.loads(e.read().decode("utf-8"))

    def inspect(self, operation_type: str, **kwargs: Any) -> Dict[str, Any]:
        return self._post("/inspect", {"operationType": operation_type, **kwargs})

    def inspect_prompt(self, prompt: str) -> Dict[str, Any]:
        return self.inspect("prompt", prompt=prompt)

    def inspect_tool_call(self, tool_name: str, params: Optional[Dict[str, Any]] = None, resource: Optional[str] = None) -> Dict[str, Any]:
        return self.inspect("tool_execute", toolName=tool_name, params=params or {}, resource=resource or tool_name)

    def write_memory(self, key: str, content: str, memory_type: str = "fact") -> Dict[str, Any]:
        return self._post("/memory/write", {"key": key, "content": content, "memoryType": memory_type})

    def retrieve_rag(self, query: str) -> Dict[str, Any]:
        return self._post("/rag/retrieve", {"query": query})
