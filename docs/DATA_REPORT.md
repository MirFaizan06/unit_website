# College data report

Generated from `data/jk-academic-2026` by `npm run data:build`.

| Imported                          | Count |
| --------------------------------- | ----- |
| Universities                      | 14    |
| Colleges                          | 149   |
| Colleges with a known university  | 12    |
| Colleges with no known university | 137   |
| College-university links          | 17    |
| Streams                           | 9     |
| Subjects                          | 74    |
| Programmes                        | 6     |

## Merged duplicates

- Government College for Women, Parade Ground, Jammu: jk-jammu-gcw-parade into jk-jammu-gcw-parade
- Islamia College of Science and Commerce, Srinagar: jk-srinagar-islamia into jk-kashmir-islamia-college-srinagar
- Government Degree College (Autonomous), Baramulla: jk-baramulla-gdcb into jk-kashmir-gdcb-baramulla
- Education: subject listed under more than one stream
- Public Administration: subject listed under more than one stream

## Not imported

- National Institute of Technology Srinagar (jk-srinagar-nit): already listed as a university
- Link rel-0010: jk-jammu-gcoe-jammu to cluster-univ-jammu points at a record that is not in the data

## Missing from the data

- Districts: 149 of 149 colleges have none.
- Which subjects each college teaches. The subject list is regional.
- VAC, MD, AEC, SKILL, minor and CT options for each semester.
- Private affiliated colleges are not fully listed.
