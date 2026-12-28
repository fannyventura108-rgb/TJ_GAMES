@echo off
set /p SERVER=Digite o IP do computador servidor (ex: 192.168.1.10): 
start "" "http://%SERVER%:5000/client"
