
.PHONY: dev web api mobile install build clean devices


# Start all applications
dev: 
	powershell -NoProfile -Command "Start-Process powershell -ArgumentList '-NoExit','-Command','Set-Location D:\ShopFlow\web; npm run dev'"
	powershell -NoProfile -Command "Start-Process powershell -ArgumentList '-NoExit','-Command','Set-Location D:\ShopFlow\backend; npm run start:dev'"
	powershell -NoProfile -Command "Start-Process powershell -ArgumentList '-NoExit','-Command','Set-Location D:\ShopFlow\mobile-xpo; npx expo start -c'"
