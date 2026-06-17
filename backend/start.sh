#!/bin/bash
source venv/bin/activate
nohup uvicorn main:app > backend.log 2>&1 < /dev/null &
