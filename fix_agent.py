import re

with open("backend/agent.py", "r") as f:
    content = f.read()

new_func = """
        current_messages = clean_messages.copy()
        output_messages = []
        
        while True:
            response = llm_with_tools.invoke([sys_msg] + current_messages)
            output_messages.append(response)
            
            if not response.tool_calls:
                response.name = agent_name
                break
                
            tool_msgs = []
            pending = []
            for tc in response.tool_calls:
                func_name = tc['name']
                args = tc['args']
                
                if func_name == "query_sqlite_tool":
                    result = query_sqlite(args.get("query"))
                elif func_name == "search_policies_tool":
                    result = search_policies(args.get("query"))
                elif func_name == "search_past_incidents_tool":
                    result = search_past_incidents(args.get("query"))
                elif func_name == "propose_action_tool":
                    result = f"Action proposed: {args.get('action')}. Awaiting human approval."
                    pending.append({"action": args.get("action"), "reason": args.get("reason"), "agent": agent_name})
                else:
                    result = "Unknown tool"
                
                tool_msgs.append(ToolMessage(content=result, tool_call_id=tc['id']))
            
            output_messages.extend(tool_msgs)
            
            if pending:
                 return {"messages": output_messages, "pending_actions": pending, "sender": agent_name}
            
            current_messages.extend([response] + tool_msgs)
            
        return {"messages": output_messages, "sender": agent_name}
"""

start_str = "        response = llm_with_tools.invoke([sys_msg] + clean_messages)"
end_str = "        return {\"messages\": [response], \"sender\": agent_name}"

idx_start = content.find(start_str)
idx_end = content.find(end_str) + len(end_str)

new_content = content[:idx_start] + new_func + content[idx_end:]

with open("backend/agent.py", "w") as f:
    f.write(new_content)
