# Nexo Smart Tech HMS - Application flow

## Patient journey

```mermaid
flowchart TD
    reg["Register patient"] --> appt["Book appointment"]
    reg --> walk["Walk-in"]
    appt --> checkin["OPD check-in (token)"]
    walk --> checkin
    reg --> er["Emergency case<br/>(an unknown patient can be registered later)"]
    reg --> dia["Schedule dialysis"]

    checkin --> consult["Consultation"]
    consult --> opdDone["Complete visit"]
    consult -- "Admit" --> ipd["IPD admission: choose a bed"]
    er --> treat["Treat: notes, tests, medicines, charges"]
    treat -- "Admit to IPD" --> ipd
    treat --> close["Close case: Discharged, Referred, LAMA, Deceased"]

    ipd --> stay["Ward stay: notes, tests, medicines, charges"]
    stay <-- "Transfer bed" --> icu["ICU bed: ICU charting"]
    stay --> check["Discharge check: final bill, unpaid bills, pending results"]
    icu --> check
    check --> discharge["Discharge (condition required)"]

    dia --> run["Start and complete session"]

    opdDone --> billing["Billing: unpaid invoice"]
    close --> billing
    discharge --> billing
    run --> billing
    billing --> pay["Payment: Cash, Card or UPI"]

    opdDone --> summary["Discharge / visit summary"]
    close --> summary
    discharge --> summary
    pay --> reports["Reports and dashboard"]
```

## Medicines

```mermaid
flowchart TD
    order["Doctor saves medicines on a visit or case"] --> stock["Stock reduced, sale recorded"]
    stock --> where{"Where is the patient?"}
    where -- "OPD" --> own["Own unpaid invoice in Billing"]
    where -- "IPD" --> adm["Added to the admission bill, invoiced at discharge"]
    where -- "Emergency" --> case["Added to the case bill, invoiced when closed"]

    counter["Pharmacy counter sale"] --> who{"Registered patient?"}
    who -- "No" --> cash["Walk-in: paid at once, receipt"]
    who -- "Yes, open visit chosen" --> adm2["Added to that visit's bill"]
    who -- "Yes, otherwise" --> own
```

## When each bill appears

| What | Appears in Billing |
|---|---|
| Lab test (OPD, IPD, registered emergency) | As soon as it is ordered |
| OPD medicines | As soon as they are saved |
| OPD consultation and charges | When the visit is completed |
| Emergency medicines and charges | When the case is closed |
| IPD bed days, medicines and charges | At discharge |
| Dialysis fee | When the session is completed |
| Walk-in pharmacy sale | Not an invoice: paid at the counter, counted in Reports |

## Who does what

| Step | Roles |
|---|---|
| OPD check-in | Admin, receptionist, nurse |
| Register an emergency arrival | Admin, receptionist, doctor, nurse |
| Consult, prescribe, complete a visit, close an emergency case | Admin, doctor |
| Admit, transfer, discharge | Admin, receptionist, nurse |
| ICU charting, running dialysis | Admin, doctor, nurse |
| Billing and pharmacy counter | Admin, receptionist |
| Discount or cancel an invoice | Admin |
