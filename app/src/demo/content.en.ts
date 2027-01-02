// English text of the example project. content.es.ts holds the same project in Spanish: same order, same coding.
// The landing page quotes the start of the first interview word for word.

import type { DemoContent } from './content.ts'

export const contentEn: DemoContent = {
  description: 'Fictional interviews with primary and secondary school teachers, a PDF report and a picture, to show how the app works.',
  codebook: [
    ['Workload', [
      ['Not enough planning time', 'Hours for planning, grading and seeing parents that do not fit in the working day.'],
      ['Working at home', 'School work done at night or on weekends.'],
      ['Paperwork', 'Records, spreadsheets, reports and platforms that have nothing to do with teaching.'],
    ]],
    ['Wellbeing', [
      ['Stress', 'Tension or pressure that the interviewee calls by that name.'],
      ['Emotional exhaustion', 'Tiredness that rest does not fix; the feeling of having nothing left to give.'],
      ['Self-care', 'What people do to protect themselves: limits, sports, therapy, switching off.'],
    ]],
    ['Relationships', [
      ['Support from colleagues', 'Help, comfort or joint work with other teachers.'],
      ['School leadership', 'How the leadership team supports, demands or looks away.'],
      ['Families', 'Contact with parents: working together, complaints, expectations.'],
    ]],
    ['Meaning of the work', [
      ['Vocation', 'Reasons to stay: the students, the learning, the impact.'],
      ['Thinking of leaving', 'Thoughts or plans of leaving teaching or the school.'],
    ]],
  ],
  variables: ['School type', 'Area', 'Experience', 'Gender'],
  interviews: [
    {
      name: 'Interview 01 — Carolina, Language Arts',
      vars: { 'School type': 'Public', Area: 'Urban', Experience: '16 years or more', Gender: 'Woman' },
      text: `Q: To start, what is a normal week like for you?

  A: A normal week starts on Sunday afternoon, to be honest. I sit down to plan because there isn't a spare minute during the week. My contract is forty-two hours and thirty-eight are in the classroom, so what's left isn't even enough to grade one class's tests.

  Q: And what do you do with the grading?

  A: I take it home. I grade at night, after putting my kids to bed. My husband doesn't even ask anymore, he knows the desk in the living room is mine until midnight. Some weeks I grade a hundred and twenty tests, and nobody sees that.

  Q: How do you feel about that?

  A: Tired. But it's a strange kind of tired, because sleep doesn't fix it. By Friday I feel like there's nothing left inside me, like I'm empty. Last year I was on medical leave for two months because of stress, and when I came back nothing had changed.

  Q: What helped you through that time?

  A: My colleagues in the department. Paula covered my classes without anyone asking her to and messaged me every week. In the staff room we hold each other up a lot, we laugh about what happens to us. That's saved me more than any wellbeing workshop.

  Q: And the leadership team?

  A: The principal is a good person, but he's always asking for things. Spreadsheets, evidence, the digital class register, the reports for the inspectors. Every week there's a new form. I get that he's under pressure too, but in the end the one filling it all in is me.

  Q: Have you thought about leaving the school?

  A: Yes, this year I thought about it seriously. I looked at jobs doing other things, in publishing. I didn't go because when a kid who couldn't read in March reads you a whole story in October, I wouldn't trade that for anything. But I don't know how much longer I can take it like this.`,
      quotes: [
        ["I sit down to plan because there isn't a spare minute during the week. My contract is forty-two hours and thirty-eight are in the classroom, so what's left isn't even enough to grade one class's tests.", ['Not enough planning time', 'Working at home']],
        ['I take it home. I grade at night, after putting my kids to bed.', ['Working at home']],
        ["But it's a strange kind of tired, because sleep doesn't fix it. By Friday I feel like there's nothing left inside me, like I'm empty.", ['Emotional exhaustion']],
        ['Last year I was on medical leave for two months because of stress, and when I came back nothing had changed.', ['Stress']],
        ['In the staff room we hold each other up a lot, we laugh about what happens to us.', ['Support from colleagues']],
        ["Spreadsheets, evidence, the digital class register, the reports for the inspectors. Every week there's a new form.", ['Paperwork', 'School leadership']],
        ['Yes, this year I thought about it seriously. I looked at jobs doing other things, in publishing.', ['Thinking of leaving']],
        ["when a kid who couldn't read in March reads you a whole story in October, I wouldn't trade that for anything.", ['Vocation']],
      ],
    },
    {
      name: 'Interview 02 — Matías, Math',
      vars: { 'School type': 'Subsidized private', Area: 'Urban', Experience: '0 to 5 years', Gender: 'Man' },
      text: `Q: How long have you been teaching?

  A: This is my fourth year. I got to the school straight out of college and they gave me five classes and a homeroom right away. Nobody prepares you for that at university.

  Q: What's the hardest part?

  A: The hardest part is that everything is urgent. You have to plan, make the worksheets, adapt the tests for the kids in the inclusion program, answer emails from parents and, on top of that, teach. The planning hours go to meetings that could have been an email.

  Q: What's your relationship with the parents like?

  A: It depends. Some families are a ten out of ten, they write just to say thank you. But then there are others who message you on WhatsApp at eleven at night to complain about a grade. Once a dad waited for me outside the school to argue about an F. That time I did feel really stressed, I'm not going to lie.

  Q: Do you have a way of switching off?

  A: This year I started setting limits. I mute my phone at eight and I don't open my school email on Sundays. I also went back to playing soccer on Thursdays. It was hard, because at first I felt guilty, like I was letting people down.

  Q: And your colleagues?

  A: The math department is super close. We share worksheets and tests, so we're not all starting from scratch. The head of curriculum is young too, and he gets it. When I told him I was swamped, he took an hour of cover off me and I didn't have to beg.

  Q: Do you see yourself teaching in ten years?

  A: I love teaching. When a kid who hated math finally gets equations and tells you "sir, that was easy", you can't put a price on that. But if things stay the way they are, I don't know. A bunch of people I graduated with have already left for data analysis, and they make twice as much.`,
      quotes: [
        ['I got to the school straight out of college and they gave me five classes and a homeroom right away.', ['Not enough planning time']],
        ['You have to plan, make the worksheets, adapt the tests for the kids in the inclusion program, answer emails from parents and, on top of that, teach. The planning hours go to meetings that could have been an email.', ['Not enough planning time', 'Paperwork']],
        ['Some families are a ten out of ten, they write just to say thank you.', ['Families']],
        ["But then there are others who message you on WhatsApp at eleven at night to complain about a grade. Once a dad waited for me outside the school to argue about an F. That time I did feel really stressed, I'm not going to lie.", ['Families', 'Stress']],
        ["I mute my phone at eight and I don't open my school email on Sundays. I also went back to playing soccer on Thursdays.", ['Self-care']],
        ["We share worksheets and tests, so we're not all starting from scratch.", ['Support from colleagues']],
        ["When I told him I was swamped, he took an hour of cover off me and I didn't have to beg.", ['School leadership']],
        ['When a kid who hated math finally gets equations and tells you "sir, that was easy", you can\'t put a price on that.', ['Vocation']],
        ["But if things stay the way they are, I don't know. A bunch of people I graduated with have already left for data analysis, and they make twice as much.", ['Thinking of leaving']],
      ],
    },
    {
      name: 'Interview 03 — Rosa, rural primary school',
      vars: { 'School type': 'Public', Area: 'Rural', Experience: '16 years or more', Gender: 'Woman' },
      text: `Q: Tell me about your school.

  A: It's a multigrade school, two teachers for forty kids from first to sixth grade. It's an hour from town by bus, and in winter the road gets cut off sometimes.

  Q: How do you manage with so few people?

  A: We do everything. We're the teachers, the hall monitors, we're in charge of discipline, of the meals and sometimes even of the cleaning. They send us the same paperwork as a school with a thousand students, and it's the same two people who have to fill it in.

  Q: Does that cause you stress?

  A: It does cause me stress, yes, but more than anything it's frustrating. The admin isn't what wears me out, what wears me out is feeling that nobody at the municipal education office knows what it's like to be here. They send out memos with a deadline for the next day.

  Q: And the community?

  A: The community is the best thing about this school. The families come to everything, and if the roof needs fixing the dads show up with their tools. Out here a teacher is still somebody. That keeps you going.

  Q: How do you look after yourself?

  A: I walk a lot, I have my vegetable garden, and on weekends I try not to think about school. Over the years I've learned that if I don't take care of myself, nobody else will. I also go to therapy once a month in the city, although it's hard for me to afford.

  Q: Have you thought about moving to a school in the city?

  A: They've offered. But these kids need me, and I need them. I've been here twenty-two years, I taught the parents of the kids I have now to read.`,
      quotes: [
        ["We're the teachers, the hall monitors, we're in charge of discipline, of the meals and sometimes even of the cleaning.", ['Not enough planning time']],
        ["They send us the same paperwork as a school with a thousand students, and it's the same two people who have to fill it in.", ['Paperwork']],
        ["It does cause me stress, yes, but more than anything it's frustrating. The admin isn't what wears me out, what wears me out is feeling that nobody at the municipal education office knows what it's like to be here.", ['Stress', 'School leadership']],
        ['The families come to everything, and if the roof needs fixing the dads show up with their tools. Out here a teacher is still somebody.', ['Families']],
        ["I walk a lot, I have my vegetable garden, and on weekends I try not to think about school. Over the years I've learned that if I don't take care of myself, nobody else will. I also go to therapy once a month in the city, although it's hard for me to afford.", ['Self-care']],
        ["But these kids need me, and I need them. I've been here twenty-two years, I taught the parents of the kids I have now to read.", ['Vocation']],
      ],
    },
    {
      name: 'Interview 04 — Jorge, History',
      vars: { 'School type': 'Public', Area: 'Urban', Experience: '6 to 15 years', Gender: 'Man' },
      text: `Q: How would you describe your job today?

  A: Like putting out fires. You show up with a lesson planned and there's been a fight in the yard that morning, so the lesson turns into a conversation about how we treat each other. And that's fine, it's part of the job, but later they still expect you to have covered the unit.

  Q: How much do you work outside your hours?

  A: I'd say about ten hours a week. I grade essays on the bus, I put together presentations on Sundays. My partner says I'm married to the school.

  Q: How's your health?

  A: I sleep badly. I wake up at four thinking about everything I haven't done. The doctor told me it was stress and gave me sleeping pills. Sometimes I walk into the classroom and I've got no energy for anything, I feel like I'm playing a teacher instead of being one.

  Q: What part does the principal play?

  A: The last principal was there with you, she'd come into the classrooms, she'd tell you what was going well. The new one only shows up to ask for test scores. There's a lot of pressure about the numbers and not much interest in how we're doing.

  Q: Is there anything that keeps you there?

  A: The kids. When we're talking about the dictatorship and a student who never speaks puts his hand up to tell us what happened to his grandfather, that's when I know what I'm here for. But if I get an offer from a museum or a research job, I'm gone. I don't feel guilty saying it.`,
      quotes: [
        ["You show up with a lesson planned and there's been a fight in the yard that morning, so the lesson turns into a conversation about how we treat each other.", ['Not enough planning time']],
        ["I'd say about ten hours a week. I grade essays on the bus, I put together presentations on Sundays. My partner says I'm married to the school.", ['Working at home']],
        ["I sleep badly. I wake up at four thinking about everything I haven't done. The doctor told me it was stress and gave me sleeping pills.", ['Stress']],
        ["Sometimes I walk into the classroom and I've got no energy for anything, I feel like I'm playing a teacher instead of being one.", ['Emotional exhaustion']],
        ["The last principal was there with you, she'd come into the classrooms, she'd tell you what was going well. The new one only shows up to ask for test scores.", ['School leadership']],
        ["When we're talking about the dictatorship and a student who never speaks puts his hand up to tell us what happened to his grandfather, that's when I know what I'm here for.", ['Vocation']],
        ["But if I get an offer from a museum or a research job, I'm gone. I don't feel guilty saying it.", ['Thinking of leaving']],
      ],
    },
    {
      name: 'Interview 05 — Daniela, special education',
      vars: { 'School type': 'Subsidized private', Area: 'Urban', Experience: '6 to 15 years', Gender: 'Woman' },
      text: `Q: What does your job at the school involve?

  A: I'm the special education teacher in the inclusion program. I work with twenty-eight students spread across seven classes, and for each one I have to do a plan, assessments, reports for the family and meetings with their subject teachers.

  Q: That sounds like a lot of paperwork.

  A: It's a huge amount. I'd say half my time goes on forms so the program doesn't lose its funding. There are reports nobody reads, but if one's missing when the inspectors come, we get fined. I finish the reports at home almost every night.

  Q: What's it like working with the classroom teachers?

  A: With some of them it's wonderful, we plan together and we co-teach. With others you feel like a visitor, like you're in the way. That really wears you down, because you have to fight for every single adaptation.

  Q: And with the families?

  A: My students' families tend to be very tired. A lot of the moms are raising their kids alone and working all day. I try to be there for them, but sometimes I call ten times to set up a meeting and nobody comes.

  Q: How are you doing?

  A: I'm worn out, to be honest. I feel like I give and give and it's never enough. This year I started going to yoga, and I have a group of special ed teachers I get together with once a month to talk. That clears my head.

  Q: Why do you keep going?

  A: Because I saw a boy with autism who didn't speak say his name in front of the class. Things like that stay with you forever.`,
      quotes: [
        ['I work with twenty-eight students spread across seven classes, and for each one I have to do a plan, assessments, reports for the family and meetings with their subject teachers.', ['Not enough planning time']],
        ["I'd say half my time goes on forms so the program doesn't lose its funding. There are reports nobody reads, but if one's missing when the inspectors come, we get fined.", ['Paperwork']],
        ['I finish the reports at home almost every night.', ['Working at home']],
        ["With others you feel like a visitor, like you're in the way.", ['Support from colleagues']],
        ['A lot of the moms are raising their kids alone and working all day. I try to be there for them, but sometimes I call ten times to set up a meeting and nobody comes.', ['Families']],
        ["I'm worn out, to be honest. I feel like I give and give and it's never enough.", ['Emotional exhaustion']],
        ['This year I started going to yoga, and I have a group of special ed teachers I get together with once a month to talk. That clears my head.', ['Self-care', 'Support from colleagues']],
        ["Because I saw a boy with autism who didn't speak say his name in front of the class. Things like that stay with you forever.", ['Vocation']],
      ],
    },
    {
      name: 'Interview 06 — Felipe, PE',
      vars: { 'School type': 'Public', Area: 'Rural', Experience: '0 to 5 years', Gender: 'Man' },
      text: `Q: How did you end up at this school?

  A: I applied through the district's open call and got a technical high school up in the foothills. I teach PE and I also run the after-school sports.

  Q: What's your workload like?

  A: Different from the classroom teachers, because I have less grading. But the sports clubs finish at six and the tournaments are on Saturdays. If you add in the trips with the students, I easily work fifty hours a week and they pay me for forty-four.

  Q: How do you deal with being tired?

  A: I work out, obviously. For me, sports are what keep me grounded. I also set myself some rules: I don't answer messages from parents outside working hours, and I made that clear at the first meeting. Some of them were annoyed, but they got used to it.

  Q: What do the families tell you?

  A: On the whole they really value sports. For a lot of kids, practice is the reason they don't skip school. Their parents thank me for it all the time.

  Q: And the principal?

  A: The principal backs us up, he finds buses, he fights for funding. The problem is that everything goes through the ministry's platform and you have to upload evidence of every activity: photos, attendance lists, minutes. I spend a whole afternoon a week on that.

  Q: Would you stay?

  A: For now, yes. I feel like I make a real difference here. But I don't know if I could keep up these hours with a family.`,
      quotes: [
        ['If you add in the trips with the students, I easily work fifty hours a week and they pay me for forty-four.', ['Not enough planning time']],
        ["I work out, obviously. For me, sports are what keep me grounded. I also set myself some rules: I don't answer messages from parents outside working hours, and I made that clear at the first meeting.", ['Self-care']],
        ["For a lot of kids, practice is the reason they don't skip school. Their parents thank me for it all the time.", ['Families', 'Vocation']],
        ['The principal backs us up, he finds buses, he fights for funding.', ['School leadership']],
        ['you have to upload evidence of every activity: photos, attendance lists, minutes. I spend a whole afternoon a week on that.', ['Paperwork']],
        ["But I don't know if I could keep up these hours with a family.", ['Thinking of leaving']],
      ],
    },
    {
      name: 'Interview 07 — Ana María, Science',
      vars: { 'School type': 'Subsidized private', Area: 'Urban', Experience: '16 years or more', Gender: 'Woman' },
      text: `Q: How has teaching changed since you started?

  A: So much. When I started, twenty-five years ago, the job was teaching. Now teaching is a small part of it. The rest is recording, proving, answering and justifying. The platform makes you upload your plans lesson by lesson, and then the head of curriculum sends them back because of the formatting.

  Q: How does that affect you?

  A: The paperwork wears me out more than the students do. The students charge my batteries; the spreadsheets drain them. There are days when I get home and I can't even talk to my husband, I just collapse on the couch.

  Q: Have you had any health problems?

  A: I had a panic attack three years ago, in the middle of a parents' meeting. A dad yelled at me in front of everyone over his daughter's grade and I froze. Since then I've been seeing a psychologist, and I've learned to notice when stress is catching up with me.

  Q: What's your relationship with your colleagues like?

  A: They're my family at school. We have lunch together every day, even if it's only fifteen minutes. We take turns covering when one of us has to go to the doctor. If it weren't for them, I'd have left by now.

  Q: Have you considered retiring early?

  A: I'm doing the math. I have six years to go and I don't know if I'll make it. It makes me sad, because I love the lab, seeing the kids' faces when something changes color. But my body is asking me to stop.`,
      quotes: [
        ['The rest is recording, proving, answering and justifying. The platform makes you upload your plans lesson by lesson, and then the head of curriculum sends them back because of the formatting.', ['Paperwork', 'School leadership']],
        ['The paperwork wears me out more than the students do. The students charge my batteries; the spreadsheets drain them.', ['Paperwork', 'Emotional exhaustion']],
        ["There are days when I get home and I can't even talk to my husband, I just collapse on the couch.", ['Emotional exhaustion']],
        ["A dad yelled at me in front of everyone over his daughter's grade and I froze.", ['Families', 'Stress']],
        ["Since then I've been seeing a psychologist, and I've learned to notice when stress is catching up with me.", ['Self-care', 'Stress']],
        ["We have lunch together every day, even if it's only fifteen minutes.", ['Support from colleagues']],
        ['We take turns covering when one of us has to go to the doctor.', ['Support from colleagues']],
        ["I'm doing the math. I have six years to go and I don't know if I'll make it.", ['Thinking of leaving']],
        ["I love the lab, seeing the kids' faces when something changes color.", ['Vocation']],
      ],
    },
    {
      name: 'Interview 08 — Ignacio, English',
      vars: { 'School type': 'Subsidized private', Area: 'Rural', Experience: '6 to 15 years', Gender: 'Man' },
      text: `Q: What's your day like?

  A: I teach English from fifth grade to senior year, that's eleven classes. There are five minutes between classes, and in those five minutes I have to change rooms, hook up the projector and remember where I'd left off with each group.

  Q: Do you have enough time?

  A: Never. Planning hours exist on paper, but in practice they fill them up with cover. If a colleague is out, whoever has a free period takes the class. So I do my planning at home, and the tests too.

  Q: How do you feel by the end of the semester?

  A: Wrecked. In July and December I always get sick, as if my body waited for the break to fall apart. This year there was a week when I couldn't get out of bed. It wasn't laziness, I just couldn't.

  Q: Is there anywhere you get support?

  A: A few of us younger teachers set up a WhatsApp group to share materials and to vent. It helps a lot, you realize you're not the only one. The school organized a self-care day, but it was on a Friday after classes and it ended up being one more burden.

  Q: What would you like to see change?

  A: For them to respect our planning hours and get rid of half the record-keeping. That alone would change everything. I like teaching English, I like seeing a kid from the countryside talk to a tourist. I don't want to leave, but I don't want to get sick either.`,
      quotes: [
        ["There are five minutes between classes, and in those five minutes I have to change rooms, hook up the projector and remember where I'd left off with each group.", ['Not enough planning time']],
        ['Planning hours exist on paper, but in practice they fill them up with cover. If a colleague is out, whoever has a free period takes the class. So I do my planning at home, and the tests too.', ['Not enough planning time', 'Working at home']],
        ["Wrecked. In July and December I always get sick, as if my body waited for the break to fall apart. This year there was a week when I couldn't get out of bed.", ['Emotional exhaustion']],
        ["It helps a lot, you realize you're not the only one.", ['Support from colleagues']],
        ['The school organized a self-care day, but it was on a Friday after classes and it ended up being one more burden.', ['School leadership']],
        ['For them to respect our planning hours and get rid of half the record-keeping.', ['Not enough planning time', 'Paperwork']],
        ["I like seeing a kid from the countryside talk to a tourist. I don't want to leave, but I don't want to get sick either.", ['Vocation', 'Thinking of leaving']],
      ],
    },
  ],
  groups: [
    ['Rural schools', 'Area', 'Rural'],
    ['More than 15 years of experience', 'Experience', '16 years or more'],
  ],
  memos: [
    ['Paperwork as the main source of burnout', 'Paperwork',
      'Several interviewees separate the tiredness that comes from teaching (which "charges the batteries") from the tiredness of recording and proving (which "drains" them). Check whether this shows up in every school type or only in subsidized private schools.'],
    ['Support from colleagues cushions, but does not solve', 'Support from colleagues',
      'The staff room and the WhatsApp groups come up as emotional support. Careful: nobody says that support from colleagues reduces the workload; it reduces the loneliness. Look for negative cases.'],
    ['Vocation and thinking of leaving live side by side', 'Thinking of leaving',
      'Almost everyone who thinks about leaving gives, in the same answer, a vocational reason to stay. It may be a pattern of ambivalence rather than two separate positions.'],
  ],
  pdf: {
    name: 'Staff climate report 2026',
    text: `FICTIONAL DOCUMENT · CREATED FOR THE EXAMPLE PROJECT
Staff climate report 2026
Los Aromos High School · School climate team · August 2026
1. Introduction
This report sums up the staff climate survey answered by 46 of the school's 52 teachers in July. Its
purpose is to guide decisions for the second semester about workload and about the wellbeing of the
team.
2. Main results
STATEMENT AGREE
My planning hours are enough for planning and grading 18%
I do school work outside my working hours at least three days a week 74%
Records and platforms take time away from my teaching 81%
I can count on my colleagues' support when I need it 87%
The leadership team cares about my wellbeing 39%
n = 46. Five-point scale; “agree” adds up “agree” and “strongly agree”.
3. Time spent on administrative tasks
Weekly hours reported, average by type of task:
Digital class register 3.1 h
Evidence on platforms 2.5 h
Reports to parents 1.8 h
Curriculum office spreadsheets 1.5 h
The open answers keep coming back to the same idea: time spent recording and proving is time not
spent preparing lessons. Several teachers say that they finish these tasks at night or, when the week
has been too full to keep up, on weekends.
Staff climate report 2026 1

4. What teachers say
“In the staff room we keep each other going. What's missing is someone from above asking how we
are before they ask for another spreadsheet.”
Open answer, high school teacher.
Mentions of support from colleagues are by far the most positive in the survey. The relationship with the
leadership team, on the other hand, comes up alongside demands and deadlines.
5. Recommendations for the second semester
Protect planning hours: do not use them for cover except in emergencies.
Cut in half the evidence spreadsheets that the curriculum office asks for.
Schedule self-care activities within working hours, not after classes.
6. Next steps
The school climate team will present these results at the September staff meeting and will run the survey
again in December to compare.
Staff climate report 2026 2`,
    regions: [
      [{ name: 'Table: main results of the survey' }, ['Not enough planning time', 'Working at home', 'Paperwork']],
      [{ name: 'Chart: weekly hours on administrative tasks' }, ['Paperwork']],
      [{ from: 'The open answers', to: 'on weekends.' }, ['Paperwork', 'Working at home']],
      [{ from: '“In the staff room', to: 'high school teacher.' }, ['Support from colleagues', 'School leadership']],
      [{ from: 'Protect planning hours', to: 'not after classes.' }, ['Not enough planning time', 'Self-care']],
    ],
    memo: [
      'The report confirms what the interviews say',
      "The school's survey (87% feel supported by colleagues, 39% by the leadership team) repeats the contrast in the interviews: support comes from peers, pressure from above. Useful for triangulating, but it is a different school: do not mix its figures with the cases.",
    ],
  },
  study: {
    questions: [
      ['How are teachers doing?', '2026-11-03T15:20:00.000Z'],
      ['What makes teachers stay or leave?', '2026-11-18T14:05:00.000Z', 'it was too broad and almost everyone talked about leaving'],
    ],
    belief: ['That they leave over money and that the youngest ones put up with less.', '2026-11-03T15:24:00.000Z'],
    subquestions: ['What wears them out?', 'What keeps them going?', 'What makes them think of leaving?'],
    findings: [
      {
        claims: [
          ['Support from colleagues cushions, but does not solve', '2026-11-20T13:10:00.000Z'],
          ['Support from colleagues is mostly company', '2026-12-04T16:40:00.000Z'],
        ],
        answers: 1,
        support: ['It helps a lot', 'We have lunch together', 'In the staff room'],
        against: ['We share worksheets', 'We take turns', 'With others you feel'],
        explanation: [
          'For several teachers, colleagues are the people they vent with. Ignacio puts it like this:',
          "It is not the same for everyone. In Matías's department they also save each other work:",
          'The difference seems to lie in what they share: only the mood, or the tasks as well.',
        ],
        placed: [['It helps a lot', 1], ['We share worksheets', 2]],
      },
      {
        claims: [['What wears them out most is not teaching, it is the paperwork', '2026-11-25T18:30:00.000Z']],
        answers: 0,
        support: ['The paperwork wears me out', "I'd say half my time", 'you have to upload evidence', 'Spreadsheets, evidence'],
        against: ['It does cause me stress'],
        explanation: [
          'Several of them separate the classroom from everything that has to be filled in afterwards. Ana María says it plainly:',
          'Rosa sees it differently. At her rural school there is too much paperwork as well, but what wears her out is something else:',
        ],
        placed: [['The paperwork wears me out', 1], ['It does cause me stress', 2]],
      },
      {
        claims: [['The work gets finished at home', '2026-12-09T12:15:00.000Z']],
        answers: 0,
        support: ['I take it home', "I'd say about ten hours", 'I finish the reports', 'Planning hours exist'],
        against: [],
      },
    ],
    notes: [['We share worksheets', 'Here it also saves them work.']],
    method: 'I read {{interviews}} and marked {{phrases}} in them with {{labels}}. The first finding used to say {{first}}. I changed it because it did not say what that support consists of.',
  },
  picture: {
    name: 'Staff room bulletin board',
    regions: [
      ['Reminder from the curriculum office: plans and evidence on the platform', ['Paperwork']],
      ['Mandatory self-care workshop, after classes', ['School leadership', 'Self-care'],
        "Ignacio's same complaint (interview 08): self-care is scheduled outside working hours and ends up being one more burden."],
      ['Cover calendar for August', ['Not enough planning time']],
      ['Thank-you note to Paula', ['Support from colleagues'],
        "Matches interview 01: Paula covered Carolina's classes. The bulletin board shows the support that official records leave out."],
      ['Grade spreadsheets at 11:40 pm', ['Working at home', 'Paperwork']],
    ],
  },
  network: {
    name: 'Teacher burnout model',
    nodes: ['Paperwork', 'Not enough planning time', 'Working at home', 'Emotional exhaustion', 'Stress', 'Support from colleagues', 'Thinking of leaving', 'Vocation'],
    links: [
      ['Paperwork', 'causes', 'Not enough planning time'],
      ['Not enough planning time', 'causes', 'Working at home'],
      ['Working at home', 'causes', 'Emotional exhaustion'],
      ['Stress', 'is associated with', 'Emotional exhaustion'],
      ['Support from colleagues', 'contradicts', 'Emotional exhaustion'],
      ['Emotional exhaustion', 'causes', 'Thinking of leaving'],
      ['Vocation', 'contradicts', 'Thinking of leaving'],
    ],
  },
}
