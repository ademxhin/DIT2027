# Επίδειξη μέσω Railway

Η εφαρμογή μπορεί να αποκτήσει σύνδεσμο HTTPS που λειτουργεί και με τον υπολογιστή κλειστό. Το [Railway Free](https://docs.railway.com/pricing/free-plan) προσφέρει έναν μόνιμο δίσκο 0,5 GB. Μετά από 5–10 λεπτά χωρίς εξερχόμενη κίνηση, η υπηρεσία μπορεί να αδρανοποιηθεί. Το πρώτο αίτημα την ενεργοποιεί ξανά και ίσως αργήσει. Αν εξαντληθεί η μηνιαία πίστωση, η υπηρεσία σταματά μέχρι τον επόμενο κύκλο. Μετά το αρχικό Trial επίλεξε Free και κάνε νέα ανάπτυξη.

## 1. Προετοιμασία της υπηρεσίας

1. Δημιούργησε ένα κενό έργο στο Railway και μία κενή υπηρεσία με όνομα `shop`. Διατήρησε ένα μόνο αντίγραφο της υπηρεσίας για τη SQLite.
2. Σύνδεσε στην υπηρεσία [Volume](https://docs.railway.com/volumes) με διαδρομή `/data`. Το Dockerfile ορίζει `DATABASE_PATH=/data/eshop.db`. Αν λείπει ο δίσκος ή η διαδρομή της βάσης βρίσκεται εκτός του, η εφαρμογή αρνείται να ξεκινήσει στο Railway.
3. Το [railway.json](../railway.json) ορίζει [έλεγχο διαθεσιμότητας](https://docs.railway.com/deployments/healthchecks) στο `/api/categories`. Άφησε κενές τις εντολές build και start. Το [Dockerfile](../Dockerfile) εκκινεί το Gunicorn στη θύρα `PORT` της υπηρεσίας.

## 2. Μεταφορά μόνο της εφαρμογής

Το αποθετήριο περιλαμβάνει προσωπικά παραδοτέα. Το [Railway CLI](https://docs.railway.com/cli) ανεβάζει τα αρχεία του φακέλου πριν από το Docker build. Για να μείνουν οι αναφορές, τα βίντεο και η τοπική βάση εκτός υπηρεσίας, εκτέλεσε σε PowerShell από τη ρίζα του έργου τις παρακάτω εντολές. Το αρχείο περιέχει την τελευταία καταχωρισμένη έκδοση Git.

```powershell
$folder = Join-Path $env:TEMP ("dit2027-" + [guid]::NewGuid())
$zip = "$folder.zip"
git archive --format=zip "--output=$zip" HEAD Dockerfile .dockerignore railway.json app.py backend public deploy/requirements.txt deploy/wsgi.py
Expand-Archive -LiteralPath $zip -DestinationPath $folder
Get-ChildItem -LiteralPath $folder -Recurse -File -Force
```

Έλεγξε τη λίστα πριν από την αποστολή. Με εγκατεστημένο το CLI, εκτέλεσε στο ίδιο παράθυρο τις παρακάτω εντολές. Στο `railway link` επίλεξε το έργο που δημιούργησες και την υπηρεσία `shop`.

```powershell
Push-Location -LiteralPath $folder
railway login
railway link
railway up --service shop
Pop-Location
```

## 3. Δημόσιος σύνδεσμος και έλεγχος

Στην υπηρεσία επίλεξε [Settings → Networking → Generate Domain](https://docs.railway.com/networking/public-networking) όταν θέλεις η επίδειξη να είναι δημόσια. Κάνε redeploy για να διαβαστεί το νέο `RAILWAY_PUBLIC_DOMAIN`. Το [σημείο εισόδου](wsgi.py) δέχεται αυτό το όνομα και το `healthcheck.railway.app`. Μόνο πίσω από το [Railway](https://docs.railway.com/networking/public-networking/specs-and-limits) εμπιστεύεται μία τιμή `X-Forwarded-Proto` μέσω [ProxyFix](https://flask.palletsprojects.com/en/stable/deploying/proxy_fix/). Η τοπική εκκίνηση με `python app.py` παραμένει ίδια.

Άνοιξε τη διεύθυνση HTTPS στο κινητό. Πρόσθεσε ένα προϊόν, άλλαξε την ποσότητα και ανανέωσε τη σελίδα. Μετά από επανεκκίνηση της υπηρεσίας, επιβεβαίωσε ότι στο ίδιο πρόγραμμα περιήγησης παραμένει η ποσότητα και σε ιδιωτικό παράθυρο εμφανίζεται άδειο καλάθι. Αφαίρεσε το προϊόν και έλεγξε την αναίρεση. Οι τοπικές δοκιμές `python -m pytest tests/test_deploy.py -q` προσομοιώνουν τον διακομιστή μεσολάβησης και την επανεκκίνηση με προσωρινή βάση.
