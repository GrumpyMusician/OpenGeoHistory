## Tagging Territories

#### Compliant Date Tags and Interpretation
All date tags as well as roles for member ways in a relation must have an ISO compliant date tag `YYYY-MM-DDThh:mm` or the following shorthands: `YYYY`, `YYYY-MM`, `YYYY-MM-DD`, or `YYYY-MM-DDThh`. Seconds and timezones are not accepted as values for these tags.

Starting dates with shorthand will default to the earliest possible combination (e.g., `2000` will be `2000-01-01T00:00`).  
Ending dates with shorthand will default to the latest possible combination (e.g., `1999` will be `1999-12-31T23:59`).  

*Please note that all values are inclusive.*

#### Tagging a Relation
Territories that still exist must be tagged with `boundary=administrative` with a valid `start_date` tag.  
Territories that no longer exist must be tagged with `boundary:historical=adminstrative` with a valid `start_date` and `end_date` tag.

All territories may apply optional tags:
- `timezone`: The website will be based on UTC+0:00. This tag allows the owner to have borders adjust based on local time. Default is `UTC+0`.
- `name`: Renders the name of the territory.
- `colour`: Renders the territory in a certain color. If none is provided, the website will apply a random color.

#### Building a Relation
Ways that are part of a historic territory relation may need to have dates if the boundaries of the territory has changed throughout time.
The role of each way will indicate the timespan of which the way has existed within the territory using `YYYY-MM-DDThh:mm/YYYY-MM-DDThh:mm` and shorthand is accepted.

Start dates may be ommitted if the way was a part of the territory from the very beginning (e.g., `/YYYY-MM-DDThh:mm`). Slashes must be used.  
End dates may be ommitted if the way was a part of the territory to the very end (e.g., `YYYY-MM-DDThh:mm/`). Slashes must be used.  
The whole role may be ommitted if the way was always part of the territory (e.g., ` ` or `/`).  

#### Events
Events are nodes and must be within a relation with a `name` and `description` tag. The location of the node must be relevant to the event. The role of the node will also indicate the timespan of its duration, and follows the same conventions as ways (read above.)  

Text limits on `description`: Should the 255 character limit for `description` be a limit, use `description:1`, `description:2`, and so on until all the text can be displayed. It is advisable to keep the description short, however, perhaps under 765 characters.

There are also optional tags:
- `render`: Decides if the event will be rendered inside of the OpenGeoHistory map. Default is `yes`. Events with `render=no` will still be displayed within the events tab.
- `tag`: Filterable tag on the website. Multiple tags may be applied at once, seperated by a semicolon. Tags could be `political`, `economic`, etc...

#### Behaviors of a Relation
All ways should be tagged such that at all times relations should form a multipolygon. Please consult relations `608130`, `608129`, and `608128` as examples. Relations that may end up with broken multipolygons will have red, yellow, or purple highlighting on the map:
- RED: Dangling ways.
- YELLOW: Cut edges.
- PURPLE: Invalid Rings.

#### Interactions with JOSM
`boundary:historical` is not rendered on JOSM as OSM is not geared for historical relations. To render these boundaries, paste ``https://raw.githubusercontent.com/GrumpyMusician/OpenGeoHistory/refs/heads/main/josmstyle.mapcss`` into Map Styling in JOSM. The result should be a red dot-dash pattern.
  
<img width="550" height="425" alt="Screenshot 2026-12-24 084937" src="https://github.com/user-attachments/assets/bab593ec-c170-4c4e-9683-e521eb9b98ac" />
