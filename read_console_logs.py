import json

logs_path = r"C:\Users\admin\.gemini\antigravity-ide\brain\3dd40c78-ba0b-4267-9369-e77b7f14cef2\.system_generated\logs\transcript.jsonl"

with open(logs_path, 'r', encoding='utf-8') as f:
    for line in f:
        try:
            step = json.loads(line)
            # Look for subagent outputs or tool calls related to console logs
            if "tool_calls" in step:
                for tc in step["tool_calls"]:
                    if tc.get("name") == "capture_browser_console_logs":
                        print("Console logs captured:")
                        print(json.dumps(tc, indent=2, ensure_ascii=False))
            if "content" in step and "console" in step["content"].lower():
                print("Step Content:")
                print(step["content"])
        except Exception as e:
            pass
