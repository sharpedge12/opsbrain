import uuid
from agent import app
from langchain_core.messages import HumanMessage
thread_id = str(uuid.uuid4())
config = {'configurable': {'thread_id': thread_id}}
print("Sending message...")
events = app.stream({'messages': [HumanMessage(content='What is the status of ticket T004? check policies to see what action to take.')]}, config=config)
for event in events:
    print(event)
