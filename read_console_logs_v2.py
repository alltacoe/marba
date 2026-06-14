import json

logs_path = r"C:\Users\admin\.gemini\antigravity-ide\brain\3dd40c78-ba0b-4267-9369-e77b7f14cef2\.system_generated\logs\transcript.jsonl"

with open(logs_path, 'r', encoding='utf-8') as f:
    lines = list(f)

for idx, line in enumerate(lines):
    try:
        step = json.loads(line)
        # Check if this step is a tool call to capture_browser_console_logs
        is_console_call = False
        if "tool_calls" in step:
            for tc in step["tool_calls"]:
                if tc.get("name") == "capture_browser_console_logs":
                    is_console_call = True
                    break
        
        if is_console_call:
            # The next step should contain the tool execution result
            if idx + 1 < len(lines):
                next_step = json.loads(lines[idx + 1])
                print(f"--- Console Logs (Step {idx}) ---")
                print(next_step.get("content", "No content found"))
    except Exception as e:
        pass
