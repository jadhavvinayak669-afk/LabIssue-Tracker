# LabIssue Tracker · TYCS NoSQL project report

## Problem and design

A student whose keyboard fails during a practical needs help at a specific machine. Searching for a technician costs time and leaves no record of earlier failures. The application links a report to a lab and computer, sends it to the technical team, and preserves repair notes for later diagnosis.

The student submits a report with an optional photo. Only an administrator can assign or reassign the ticket. Technicians see only tickets currently assigned to them, including related repair records and notifications. The technician starts work and records the solution. The student sees the status history and can reopen a resolved ticket. Only the assigned technician can add troubleshooting remarks, mark a repair resolved or close the ticket. Administrators monitor the timeline and cannot directly change repair status. A blocked repair moves to Unable to Resolve for reassignment. Administrators may return in-progress work to Assigned to transfer it. Closing a ticket ends the workflow.

## Database structure

| Collection | Design and access |
| --- | --- |
| users | Unique normalized email and sparse unique rollNumber and employeeId. Passwords use bcrypt. Roles, session version and active state are checked on the server. |
| labs | Unique labCode. Removing a lab archives it so historical references survive. |
| computers | References a lab. Optional processor and OS details, installedSoftware array, currentStatus, unique computerCode and a random QR identifier. Retired devices cannot accept new reports. |
| issues | References reporter, technician, lab and computer. Embedded statusHistory keeps previous and new status, actor, time and remarks with the ticket. Optional attachments, justification and solution demonstrate flexible documents. |
| notifications | Per-recipient history, issue reference and read state. The bell polls every 20 seconds. |
| maintenance_records | Each resolution adds a separate repair linked to the computer, issue and assigned technician. A reopened ticket retains earlier repairs. |
| settings | A single configuration document stores categories and the self-registration policy. Defaults apply before first save. |

The application populates names and codes from references. MongoDB transactions commit status changes, notifications and repair records together. A sparse unique openKey prevents two unresolved reports for the same computer and category. Generic Other or General problems additionally use the normalized title. This rule can group distinct faults within a specific category. A duplicate response exposes only the ticket reference. Students cannot read another reporter's details or photo.

## Query and index demonstration

The [executable demonstration](../scripts/evidence.js) uses a temporary replica set of MongoDB with synthetic records. [Recorded results](query-results.json) are illustrative test output. The normal server connects to Atlas.

1. Count high-priority tickets with an openKey.
2. Count reports created in the preceding seven days.
3. Group tickets by status using $sortByCount.
4. Find computers marked Under Maintenance and list their codes.
5. Group repair records by maintenance type and select the three most frequent.

The demonstration creates a practice lab, reads it, changes its floor and physically deletes only that disposable test record. Operational lab removal uses archival. The ticketId index found DEMO-1001 using one key and one document in the captured run. Compound indexes support time-sorted reporter, technician, status and priority queues. A labId and computerId index supports location queries. A createdAt index supports date filtering. See the [schemas](../server/models/index.js).

## Dashboard interpretation

The overview uses $match and $facet plus grouping and lookups. Pending counts Reported, Assigned, Reopened and Unable to Resolve. The remaining cards separate In Progress and Resolved, with Closed counted as resolved. Reports over time includes dates with submissions. The technician chart counts currently resolved or closed tickets attributed to the assigned technician. The maintenance collection retains all repair attempts. Date filters select the creation date of the ticket. Inventory counts are current and the maintenance flag is managed by administrators.

## Evidence and limitations

[Database creation and CRUD](screenshots/database-and-crud.png) · [Queries](screenshots/five-database-queries.png) · [Index usage](screenshots/index-usage.png) · [Report form](screenshots/report.png) · [Dashboard](screenshots/dashboard.png) · [Analytics](screenshots/analytics.png) · [Resolution](screenshots/resolved.png) · [Mobile](screenshots/mobile.png) · [Demo video](video.mp4)

The database screenshots render the script's actual results. Browser screenshots and the narrated video use synthetic data. Automated tests exercise the API, MongoDB and a browser workflow. The tests do not establish performance under campus load. Live email, hosted image storage, production HTTPS and printed-label scans require deployment validation.

Submission requires an accessible GitHub repository URL alongside this report.
