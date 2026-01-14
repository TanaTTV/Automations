@echo off
echo Fetching latest from remote to ensure we have a valid target...
git fetch origin

echo Resetting local commits to match clean remote state...
echo (Your file changes will be preserved in the staging area)
git reset --soft origin/main

echo re-staging files to ensure they are clean...
git add .

echo Committing clean Work...
git commit -m "Update DailyRx Automations (Secured)"

echo Pushing to GitHub...
git push -u origin main

echo Done!
pause
