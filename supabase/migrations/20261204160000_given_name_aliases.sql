-- Agreed mailing names: exact dictionary + one-time cleanup.
-- Russian profile only for dictionary hits. Two-word and surname swaps are
-- one-time row fixes from the reviewed list, not a general splitter.
-- Future writes: BEFORE trigger when display_name changes and locale is ru,
-- or when locale arrives as ru from empty. Switching en→ru does not rewrite.

create table if not exists public.given_name_aliases (
  source_key text primary key,
  display_form text not null
);

comment on table public.given_name_aliases is
  'Exact given-name form for a Russian profile. Lookup key is lower(trimmed name). Missing key means leave the typed name.';

alter table public.given_name_aliases enable row level security;

revoke all on table public.given_name_aliases from public, anon, authenticated;

insert into public.given_name_aliases (source_key, display_form) values
  ('алинв', 'Алина'),
  ('аллв', 'Алла'),
  ('аннa', 'Анна'),
  ('аnastasia', 'Анастасия'),
  ('вадимир', 'Владимир'),
  ('влaд', 'Влад'),
  ('галинп', 'Галина'),
  ('дмирий', 'Дмитрий'),
  ('екатеиина', 'Екатерина'),
  ('екатериеа', 'Екатерина'),
  ('инная', 'Инна'),
  ('коистина', 'Кристина'),
  ('ларисп', 'Лариса'),
  ('лилиля', 'Лилия'),
  ('любов', 'Любовь'),
  ('людмилаl', 'Людмила'),
  ('макмим', 'Максим'),
  ('маргаритa', 'Маргарита'),
  ('нааталья', 'Наталья'),
  ('олга', 'Ольга'),
  ('олнг', 'Олег'),
  ('ольгв', 'Ольга'),
  ('оьга', 'Ольга'),
  ('роксанa', 'Роксана'),
  ('саетлана', 'Светлана'),
  ('светалана', 'Светлана'),
  ('светана', 'Светлана'),
  ('светланв', 'Светлана'),
  ('свнтлана', 'Светлана'),
  ('татьна', 'Татьяна'),
  ('тatiana', 'Татьяна'),
  ('aлекс', 'Алекс'),
  ('aлександр', 'Александр'),
  ('aлександра', 'Александра'),
  ('aлена', 'Алёна'),
  ('aлина', 'Алина'),
  ('aлиса', 'Алиса'),
  ('aля', 'Аля'),
  ('aмара', 'Амара'),
  ('aнар', 'Анар'),
  ('aнастасия', 'Анастасия'),
  ('aнатасия', 'Анастасия'),
  ('aнатолий', 'Анатолий'),
  ('aндрей', 'Андрей'),
  ('aнжела', 'Анжела'),
  ('aнжелика', 'Анжелика'),
  ('aнита', 'Анита'),
  ('aнна', 'Анна'),
  ('aнтонина', 'Антонина'),
  ('aня', 'Аня'),
  ('aртур', 'Артур'),
  ('ada', 'Ада'),
  ('adelina', 'Аделина'),
  ('adrian', 'Адриан'),
  ('adriana', 'Адриана'),
  ('afina', 'Афина'),
  ('aida', 'Аида'),
  ('aina', 'Айна'),
  ('ainur', 'Айнур'),
  ('ainura', 'Айнура'),
  ('akmanat', 'Акманат'),
  ('akmaral', 'Акмарал'),
  ('aknur', 'Акнур'),
  ('aksana', 'Оксана'),
  ('albena', 'Албена'),
  ('albina', 'Альбина'),
  ('aleks', 'Алекс'),
  ('aleksandr', 'Александр'),
  ('aleksandra', 'Александра'),
  ('alena', 'Алёна'),
  ('alenaklishina', 'Алёна'),
  ('alesia', 'Алеся'),
  ('alex', 'Алекс'),
  ('alexa', 'Алекса'),
  ('alexander', 'Александр'),
  ('alexandr', 'Александр'),
  ('alexandra', 'Александра'),
  ('alexey', 'Алексей'),
  ('alfiya', 'Альфия'),
  ('ali', 'Али'),
  ('alice', 'Алиса'),
  ('alima', 'Алима'),
  ('alina', 'Алина'),
  ('aline', 'Алина'),
  ('aliona', 'Алёна'),
  ('alisa', 'Алиса'),
  ('alisia', 'Алисия'),
  ('aliya', 'Алия'),
  ('aljona', 'Алёна'),
  ('alla', 'Алла'),
  ('alma', 'Алма'),
  ('almast', 'Алмаст'),
  ('alona', 'Алёна'),
  ('alvina', 'Альвина'),
  ('alyona', 'Алёна'),
  ('aman', 'Аман'),
  ('ana', 'Ана'),
  ('ana-maria', 'Ана-Мария'),
  ('anar', 'Анар'),
  ('anara', 'Анара'),
  ('anastasi', 'Анастасия'),
  ('anastasia', 'Анастасия'),
  ('anastasiia', 'Анастасия'),
  ('anastasiya', 'Анастасия'),
  ('anastassia', 'Анастасия'),
  ('andre', 'Андрей'),
  ('andrey', 'Андрей'),
  ('andriy', 'Андрей'),
  ('andžela', 'Анжела'),
  ('anelya', 'Анеля'),
  ('angela', 'Анжела'),
  ('angelica', 'Анжелика'),
  ('angelika', 'Анжелика'),
  ('angelina', 'Ангелина'),
  ('ani', 'Ани'),
  ('anita', 'Анита'),
  ('anjela', 'Анжела'),
  ('anna', 'Анна'),
  ('annaturitsina', 'Анна'),
  ('anton', 'Антон'),
  ('antoniì', 'Антоний'),
  ('antonina', 'Антонина'),
  ('anvara', 'Анвара'),
  ('anžela', 'Анжела'),
  ('anzelika', 'Анжелика'),
  ('anželika', 'Анжелика'),
  ('anzelina', 'Анжелина'),
  ('anzhela', 'Анжела'),
  ('anzhelika', 'Анжелика'),
  ('arina', 'Арина'),
  ('arman', 'Арман'),
  ('armenuhi', 'Арменуи'),
  ('arpine', 'Арпинэ'),
  ('artem', 'Артём'),
  ('arus', 'Арус'),
  ('asel', 'Асель'),
  ('asena', 'Асена'),
  ('asia', 'Ася'),
  ('asiya', 'Асия'),
  ('asmik', 'Асмик'),
  ('assem', 'Асем'),
  ('asya', 'Ася'),
  ('aurelia', 'Аурелия'),
  ('aurika', 'Аурика'),
  ('avrora', 'Аврора'),
  ('aygun', 'Айгюн'),
  ('aynur', 'Айнур'),
  ('bakhitgul', 'Бахытгуль'),
  ('bakytgul', 'Бакытгуль'),
  ('balevtina', 'Валентина'),
  ('bela', 'Бэла'),
  ('bella', 'Белла'),
  ('boris', 'Борис'),
  ('ceргей', 'Сергей'),
  ('cholpon', 'Чолпон'),
  ('christina', 'Кристина'),
  ('corina', 'Корина'),
  ('cristian', 'Кристиан'),
  ('cristina', 'Кристина'),
  ('damira', 'Дамира'),
  ('dana', 'Дана'),
  ('danaia', 'Даная'),
  ('daniel', 'Даниэль'),
  ('danila', 'Данила'),
  ('daria', 'Дарья'),
  ('darina', 'Дарина'),
  ('darja', 'Дарья'),
  ('debora', 'Дебора'),
  ('denis', 'Денис'),
  ('denys', 'Денис'),
  ('diana', 'Диана'),
  ('dilbar', 'Дильбар'),
  ('dilfuza', 'Дильфуза'),
  ('dilnoza', 'Дильноза'),
  ('dima', 'Дима'),
  ('dina', 'Дина'),
  ('dinara', 'Динара'),
  ('dmitriy', 'Дмитрий'),
  ('dmitry', 'Дмитрий'),
  ('dmytro', 'Дмитрий'),
  ('dorina', 'Дорина'),
  ('eва', 'Ева'),
  ('eвгения', 'Евгения'),
  ('eкатерина', 'Екатерина'),
  ('eлена', 'Елена'),
  ('eduard', 'Эдуард'),
  ('egor', 'Егор'),
  ('ekaterina', 'Екатерина'),
  ('eldvin2007', 'Элдвин'),
  ('elen', 'Елена'),
  ('elena', 'Елена'),
  ('eleny', 'Елена'),
  ('eleonora', 'Элеонора'),
  ('elina', 'Элина'),
  ('elisaveta', 'Елизавета'),
  ('elisey', 'Елисей'),
  ('elizaveta', 'Елизавета'),
  ('ella', 'Элла'),
  ('elmira', 'Эльмира'),
  ('elnura', 'Эльнура'),
  ('elvir', 'Эльвир'),
  ('elvira', 'Эльвира'),
  ('elya', 'Эля'),
  ('elza', 'Эльза'),
  ('emil', 'Эмиль'),
  ('erika', 'Эрика'),
  ('erkin', 'Эркин'),
  ('ernar', 'Ернар'),
  ('ernesta', 'Эрнеста'),
  ('esma', 'Эсма'),
  ('estera', 'Эстера'),
  ('eudochia', 'Евдокия'),
  ('eugen', 'Евгений'),
  ('eugene', 'Евгений'),
  ('eugeniya', 'Евгения'),
  ('eva', 'Ева'),
  ('evgenia', 'Евгения'),
  ('evgeniia', 'Евгения'),
  ('evgenij', 'Евгений'),
  ('evgeniy', 'Евгений'),
  ('evgeniya', 'Евгения'),
  ('evghenia', 'Евгения'),
  ('ewa', 'Ева'),
  ('faina', 'Фаина'),
  ('farida', 'Фарида'),
  ('feruza', 'Феруза'),
  ('fidan', 'Фидан'),
  ('fidaus', 'Фидаус'),
  ('fink.olesia', 'Олеся'),
  ('frida', 'Фрида'),
  ('fuad', 'Фуад'),
  ('gabriela', 'Габриэла'),
  ('gala', 'Гала'),
  ('gali', 'Галя'),
  ('galia', 'Галя'),
  ('galina', 'Галина'),
  ('galya', 'Галя'),
  ('galyna', 'Галина'),
  ('gayane', 'Гаяне'),
  ('genadij', 'Геннадий'),
  ('genia', 'Женя'),
  ('genrikh', 'Генрих'),
  ('gergana', 'Гергана'),
  ('gia', 'Гия'),
  ('gleb', 'Глеб'),
  ('gohar', 'Гоар'),
  ('gouzel', 'Гузель'),
  ('greta', 'Грета'),
  ('grisha', 'Гриша'),
  ('gulbahor', 'Гулбахор'),
  ('guldana', 'Гульдана'),
  ('gulmira', 'Гульмира'),
  ('gulnara', 'Гульнара'),
  ('gulsanat', 'Гульсанат'),
  ('gulsim', 'Гульсим'),
  ('gulya', 'Гуля'),
  ('gunel', 'Гюнель'),
  ('gusman', 'Гусман'),
  ('guzel', 'Гузель'),
  ('halina', 'Галина'),
  ('halyna', 'Галина'),
  ('hanna', 'Ганна'),
  ('hasmik', 'Асмик'),
  ('helen', 'Елена'),
  ('helena', 'Елена'),
  ('iana', 'Яна'),
  ('ida', 'Ида'),
  ('igor', 'Игорь'),
  ('ilana', 'Илана'),
  ('ilmira', 'Ильмира'),
  ('ilona', 'Илона'),
  ('ilya', 'Илья'),
  ('ina', 'Ина'),
  ('indira', 'Индира'),
  ('inesa', 'Инесса'),
  ('i̇nesa', 'Инесса'),
  ('iness', 'Инесса'),
  ('inessa', 'Инесса'),
  ('inga', 'Инга'),
  ('inna', 'Инна'),
  ('ira', 'Ира'),
  ('irena', 'Ирена'),
  ('irene', 'Ирина'),
  ('irina', 'Ирина'),
  ('irisha', 'Ириша'),
  ('irma', 'Ирма'),
  ('iryna', 'Ирина'),
  ('ismayil', 'Исмаил'),
  ('iulia', 'Юлия'),
  ('iuliia', 'Юлия'),
  ('ivan', 'Иван'),
  ('iya', 'Ия'),
  ('jana', 'Яна'),
  ('janar', 'Жанар'),
  ('janara', 'Жанара'),
  ('janetta', 'Жанетта'),
  ('janina', 'Янина'),
  ('janna', 'Жанна'),
  ('jekaterina', 'Екатерина'),
  ('jelena', 'Елена'),
  ('jenya', 'Женя'),
  ('jevgenija', 'Евгения'),
  ('jildiz', 'Жылдыз'),
  ('juli', 'Юля'),
  ('julia', 'Юлия'),
  ('julieta', 'Джульетта'),
  ('julietta', 'Джульетта'),
  ('julija', 'Юлия'),
  ('juliya', 'Юлия'),
  ('jura', 'Юра'),
  ('kристина', 'Кристина'),
  ('kсения', 'Ксения'),
  ('kaри', 'Кари'),
  ('kaтерина', 'Катерина'),
  ('kairat', 'Кайрат'),
  ('kamila', 'Камила'),
  ('kamshat', 'Камшат'),
  ('karime', 'Кариме'),
  ('karina', 'Карина'),
  ('karine', 'Каринэ'),
  ('katarina', 'Катарина'),
  ('katerina', 'Катерина'),
  ('kateryna', 'Екатерина'),
  ('kati', 'Катя'),
  ('katia', 'Катя'),
  ('katrina', 'Катрина'),
  ('katsiaryna', 'Екатерина'),
  ('katya', 'Катя'),
  ('keniya', 'Ксения'),
  ('kira', 'Кира'),
  ('kirill', 'Кирилл'),
  ('konstantin', 'Константин'),
  ('kopzhan', 'Копжан'),
  ('kosta', 'Коста'),
  ('kostiantyn', 'Константин'),
  ('krista', 'Криста'),
  ('kristina', 'Кристина'),
  ('kristine', 'Кристина'),
  ('kristīne', 'Кристина'),
  ('ksena', 'Ксена'),
  ('ksenia', 'Ксения'),
  ('kunduz', 'Кундуз'),
  ('lada', 'Лада'),
  ('laila', 'Лейла'),
  ('lana', 'Лана'),
  ('lara', 'Лара'),
  ('larisa', 'Лариса'),
  ('larissa', 'Лариса'),
  ('lariza', 'Лариса'),
  ('larysa', 'Лариса'),
  ('laura', 'Лаура'),
  ('lazzat', 'Лаззат'),
  ('leila', 'Лейла'),
  ('lena', 'Лена'),
  ('lenka', 'Ленка'),
  ('lera', 'Лера'),
  ('lessia', 'Леся'),
  ('lesy', 'Леся'),
  ('lesya', 'Леся'),
  ('lexo', 'Лексо'),
  ('leyla', 'Лейла'),
  ('lia', 'Лия'),
  ('liana', 'Лиана'),
  ('lida', 'Лида'),
  ('lidia', 'Лидия'),
  ('lidiia', 'Лидия'),
  ('liia', 'Лия'),
  ('lika', 'Лика'),
  ('lilia', 'Лилия'),
  ('liliana', 'Лилиана'),
  ('liliia', 'Лилия'),
  ('lilija', 'Лилия'),
  ('liliya', 'Лилия'),
  ('lily', 'Лили'),
  ('lina', 'Лина'),
  ('linda', 'Линда'),
  ('liouda', 'Люда'),
  ('liuba', 'Люба'),
  ('liubov', 'Любовь'),
  ('liucia', 'Люция'),
  ('liuda', 'Люда'),
  ('liudmila', 'Людмила'),
  ('liudmyla', 'Людмила'),
  ('liya', 'Лия'),
  ('liza', 'Лиза'),
  ('lola', 'Лола'),
  ('lolita', 'Лолита'),
  ('lora', 'Лора'),
  ('luba', 'Люба'),
  ('lubavka', 'Любавка'),
  ('luda', 'Люда'),
  ('ludmila', 'Людмила'),
  ('ludmilla', 'Людмила'),
  ('lusine', 'Лусинэ'),
  ('lyazzat', 'Ляззат'),
  ('lyda', 'Люда'),
  ('lyubov', 'Любовь'),
  ('lyudmila', 'Людмила'),
  ('lyusi', 'Люся'),
  ('mарина', 'Марина'),
  ('mиди', 'Миди'),
  ('mихаил', 'Михаил'),
  ('maйя', 'Майя'),
  ('maксим', 'Максим'),
  ('maргарита', 'Маргарита'),
  ('maри', 'Мари'),
  ('maрианна', 'Марианна'),
  ('maрина', 'Марина'),
  ('maрия', 'Мария'),
  ('maрк', 'Марк'),
  ('madina', 'Мадина'),
  ('madlena', 'Мадлена'),
  ('magdalina', 'Магдалина'),
  ('mahabat', 'Махабат'),
  ('maia', 'Майя'),
  ('maira', 'Майра'),
  ('maka', 'Мака'),
  ('malika', 'Малика'),
  ('manana', 'Манана'),
  ('mara', 'Мара'),
  ('maral', 'Марал'),
  ('margarita', 'Маргарита'),
  ('maria', 'Мария'),
  ('mariam', 'Мариам'),
  ('mariana', 'Мариана'),
  ('marianna', 'Марианна'),
  ('mariia', 'Мария'),
  ('marija', 'Мария'),
  ('marika', 'Марика'),
  ('marina', 'Марина'),
  ('mari̇na', 'Марина'),
  ('mariya', 'Мария'),
  ('mariyka', 'Марийка'),
  ('mark', 'Марк'),
  ('marta', 'Марта'),
  ('maryna', 'Марина'),
  ('marzhan', 'Маржан'),
  ('masha', 'Маша'),
  ('max', 'Макс'),
  ('maya', 'Майя'),
  ('mayra', 'Майра'),
  ('mayya', 'Майя'),
  ('meлена', 'Мелена'),
  ('medina', 'Медина'),
  ('melanya', 'Меланья'),
  ('merab', 'Мераб'),
  ('mher', 'Мгер'),
  ('mia', 'Мия'),
  ('michael', 'Михаил'),
  ('michail', 'Михаил'),
  ('mihail', 'Михаил'),
  ('mila', 'Мила'),
  ('milana', 'Милана'),
  ('milena', 'Милена'),
  ('milla', 'Милла'),
  ('mina', 'Мина'),
  ('mira', 'Мира'),
  ('munara', 'Мунара'),
  ('myroslav', 'Мирослав'),
  ('myroslava', 'Мирослава'),
  ('nadezda', 'Надежда'),
  ('nadežda', 'Надежда'),
  ('nadezhda', 'Надежда'),
  ('nadia', 'Надя'),
  ('nadiia', 'Надежда'),
  ('nadin', 'Надин'),
  ('nadina', 'Надина'),
  ('nadja', 'Надя'),
  ('nadya', 'Надя'),
  ('naira', 'Наира'),
  ('nana', 'Нана'),
  ('nargiz', 'Наргиз'),
  ('nargiza', 'Наргиза'),
  ('narima', 'Нарима'),
  ('narine', 'Наринэ'),
  ('narmin', 'Нармин'),
  ('nasiba', 'Насиба'),
  ('nastassia', 'Анастасия'),
  ('nastija', 'Настя'),
  ('nata', 'Ната'),
  ('natali', 'Натали'),
  ('nataliа', 'Наталья'),
  ('natalia', 'Наталья'),
  ('natalie', 'Натали'),
  ('nataliia', 'Наталия'),
  ('natalija', 'Наталья'),
  ('nataliya', 'Наталья'),
  ('natalja', 'Наталья'),
  ('nataļja', 'Наталья'),
  ('natalka', 'Наталка'),
  ('natallia', 'Наталья'),
  ('nataly', 'Натали'),
  ('natalya', 'Наталья'),
  ('natasha', 'Наташа'),
  ('natia', 'Натия'),
  ('nazar', 'Назар'),
  ('nazima', 'Назима'),
  ('nazira', 'Назира'),
  ('nelia', 'Неля'),
  ('nelli', 'Нелли'),
  ('nellya', 'Нелля'),
  ('nelya', 'Неля'),
  ('neonila', 'Неонила'),
  ('nicolae', 'Николай'),
  ('nika', 'Ника'),
  ('nikolay', 'Николай'),
  ('nilufar', 'Нилуфар'),
  ('nina', 'Нина'),
  ('ninel', 'Нинель'),
  ('nino', 'Нино'),
  ('nodira', 'Нодира'),
  ('nona', 'Нона'),
  ('nstalija', 'Наталья'),
  ('nur', 'Нур'),
  ('nurgul', 'Нургуль'),
  ('nurken', 'Нуркен'),
  ('oксана', 'Оксана'),
  ('oлександра', 'Олександра'),
  ('oльга', 'Ольга'),
  ('oля', 'Оля'),
  ('oksana', 'Оксана'),
  ('ola', 'Оля'),
  ('oleg', 'Олег'),
  ('oleh', 'Олег'),
  ('olena', 'Олена'),
  ('olesia', 'Олеся'),
  ('olesja', 'Олеся'),
  ('olessia', 'Олеся'),
  ('olessya', 'Олеся'),
  ('olesya', 'Олеся'),
  ('olga', 'Ольга'),
  ('olha', 'Ольга'),
  ('oliga', 'Ольга'),
  ('olimpia', 'Олимпия'),
  ('olya', 'Оля'),
  ('oxana', 'Оксана'),
  ('oygul', 'Ойгуль'),
  ('pavel', 'Павел'),
  ('polina', 'Полина'),
  ('raзигуль', 'Разигуль'),
  ('rada', 'Рада'),
  ('raisa', 'Раиса'),
  ('raissa', 'Раиса'),
  ('raman', 'Роман'),
  ('ramin', 'Рамин'),
  ('ramona', 'Рамона'),
  ('ramziya', 'Рамзия'),
  ('ranokhon', 'Ранохон'),
  ('raya', 'Рая'),
  ('regina', 'Регина'),
  ('renata', 'Рената'),
  ('rezeda', 'Резеда'),
  ('rita', 'Рита'),
  ('rodica', 'Родика'),
  ('roman', 'Роман'),
  ('rositsa', 'Росица'),
  ('roxana', 'Роксана'),
  ('roza', 'Роза'),
  ('rubaba', 'Рубаба'),
  ('ruslan', 'Руслан'),
  ('ruslana', 'Руслана'),
  ('rustamjon', 'Рустамжон'),
  ('sabina', 'Сабина'),
  ('safina', 'Сафина'),
  ('saltanat', 'Салтанат'),
  ('samal', 'Самал'),
  ('sana', 'Сана'),
  ('sandra', 'Сандра'),
  ('sasha', 'Саша'),
  ('sashka', 'Сашка'),
  ('saule', 'Сауле'),
  ('savvatiy', 'Савватий'),
  ('sayyara', 'Сайяра'),
  ('sergey', 'Сергей'),
  ('serhii', 'Сергей'),
  ('sevda', 'Севда'),
  ('shahlo', 'Шахло'),
  ('shalva', 'Шалва'),
  ('sholpan', 'Шолпан'),
  ('shynar', 'Шынар'),
  ('silvia', 'Сильвия'),
  ('slava', 'Слава'),
  ('snezana', 'Снежана'),
  ('sofi', 'Софи'),
  ('sofia', 'София'),
  ('sofya', 'Софья'),
  ('solomia', 'Соломия'),
  ('sonya', 'Соня'),
  ('sophia', 'София'),
  ('stella', 'Стелла'),
  ('stepan', 'Степан'),
  ('surayo', 'Сурайё'),
  ('susanna', 'Сусанна'),
  ('svet', 'Света'),
  ('sveta', 'Света'),
  ('svetlana', 'Светлана'),
  ('svetlans', 'Светлана'),
  ('svit', 'Света'),
  ('svitlana', 'Светлана'),
  ('symbat', 'Сымбат'),
  ('tаиса', 'Таиса'),
  ('tамара', 'Тамара'),
  ('tатьяна', 'Татьяна'),
  ('tиана', 'Тиана'),
  ('taня', 'Таня'),
  ('taтатьяна', 'Татьяна'),
  ('taтьяна', 'Татьяна'),
  ('taша', 'Таша'),
  ('tais', 'Таис'),
  ('taissa', 'Таиса'),
  ('talya', 'Таля'),
  ('tamara', 'Тамара'),
  ('tamuna', 'Тамуна'),
  ('tani', 'Таня'),
  ('tania', 'Таня'),
  ('tanja', 'Таня'),
  ('tanusha', 'Танюша'),
  ('tanya', 'Таня'),
  ('tara', 'Тара'),
  ('tata', 'Тата'),
  ('tatev', 'Татев'),
  ('tati', 'Тати'),
  ('tatiana', 'Татьяна'),
  ('tatjana', 'Татьяна'),
  ('tatsiana', 'Татьяна'),
  ('tatyana', 'Татьяна'),
  ('tatyna', 'Татьяна'),
  ('tehmine', 'Тегмине'),
  ('tengiz', 'Тенгиз'),
  ('tetiana', 'Татьяна'),
  ('tetyana', 'Татьяна'),
  ('tina', 'Тина'),
  ('toня', 'Тоня'),
  ('toma', 'Тома'),
  ('tsovinar', 'Цовинар'),
  ('ula', 'Уля'),
  ('ulukbek', 'Улукбек'),
  ('ulya', 'Уля'),
  ('ulyana', 'Ульяна'),
  ('vadim', 'Вадим'),
  ('vahag', 'Вааг'),
  ('valentin', 'Валентин'),
  ('valentina', 'Валентина'),
  ('valeria', 'Валерия'),
  ('valerii', 'Валерий'),
  ('valeriu', 'Валериу'),
  ('valeriy', 'Валерий'),
  ('vanda', 'Ванда'),
  ('varvara', 'Варвара'),
  ('vasil', 'Василь'),
  ('vera', 'Вера'),
  ('veronica', 'Вероника'),
  ('veronika', 'Вероника'),
  ('vicka', 'Вика'),
  ('victor', 'Виктор'),
  ('victoria', 'Виктория'),
  ('videlina', 'Виделина'),
  ('vigen', 'Виген'),
  ('vika', 'Вика'),
  ('viki', 'Вики'),
  ('viktor', 'Виктор'),
  ('viktoria', 'Виктория'),
  ('viktoriia', 'Виктория'),
  ('viktorija', 'Виктория'),
  ('viktoriya', 'Виктория'),
  ('viola', 'Виола'),
  ('violeta', 'Виолета'),
  ('violetta', 'Виолетта'),
  ('viorica', 'Виорика'),
  ('vita', 'Вита'),
  ('vitalina', 'Виталина'),
  ('vitaly', 'Виталий'),
  ('vlad', 'Влад'),
  ('vlada', 'Влада'),
  ('vladimir', 'Владимир'),
  ('vladlena', 'Владлена'),
  ('vladymyr', 'Владимир'),
  ('volha', 'Ольга'),
  ('volodymyr', 'Владимир'),
  ('xatuna', 'Хатуна'),
  ('xenia', 'Ксения'),
  ('yana', 'Яна'),
  ('yanavoron777', 'Яна'),
  ('yanina', 'Янина'),
  ('yelena', 'Елена'),
  ('yevheniia', 'Евгения'),
  ('yula', 'Юля'),
  ('yulduz', 'Юлдуз'),
  ('yuli', 'Юля'),
  ('yulia', 'Юлия'),
  ('yuliia', 'Юлия'),
  ('yuliya', 'Юлия'),
  ('yulya', 'Юля'),
  ('zalina', 'Залина'),
  ('zamira', 'Замира'),
  ('zaneta', 'Жанета'),
  ('zanna', 'Жанна'),
  ('zebo', 'Зебо'),
  ('zhaneta', 'Жанета'),
  ('zhanna', 'Жанна'),
  ('zhannurr', 'Жаннур'),
  ('zilya', 'Зиля'),
  ('zina', 'Зина'),
  ('zlata', 'Злата'),
  ('zoia', 'Зоя'),
  ('zoya', 'Зоя'),
  ('ιννα', 'Инна')
on conflict (source_key) do update set display_form = excluded.display_form;

create or replace function public.normalize_given_name(p_name text, p_locale text)
returns text
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  raw text;
  key text;
  hit text;
  folded text;
  ch text;
  latin_ok boolean := true;
  has_cyr boolean := false;
  look_from constant text := 'ABEKMHOPCTYXaeopcxy';
  look_to constant text := 'АВЕКМНОРСТУХаеорсху';
begin
  if p_name is null then
    return null;
  end if;
  raw := regexp_replace(btrim(p_name), '\s+', ' ', 'g');
  if raw = '' or coalesce(p_locale, '') <> 'ru' then
    return raw;
  end if;

  key := lower(raw);
  select a.display_form into hit from public.given_name_aliases a where a.source_key = key;
  if hit is not null then
    return hit;
  end if;

  if raw ~ '[А-Яа-яЁёІіЇїЄєҐґ]' then
    has_cyr := true;
    for i in 1..char_length(raw) loop
      ch := substr(raw, i, 1);
      if ch ~ '[A-Za-z]' and strpos(look_from, ch) = 0 then
        latin_ok := false;
        exit;
      end if;
    end loop;
  end if;

  if has_cyr and latin_ok and raw ~ '[A-Za-z]' then
    folded := translate(raw, look_from, look_to);
    if folded is distinct from raw then
      select a.display_form into hit
      from public.given_name_aliases a
      where a.source_key = lower(folded);
      if hit is not null then
        return hit;
      end if;
      return folded;
    end if;
  end if;

  return raw;
end;
$$;

comment on function public.normalize_given_name(text, text) is
  'Russian profile: exact given_name_aliases hit, else fold Latin lookalikes inside an already Cyrillic name. Other locales and unknown Latin names stay as typed.';

revoke all on function public.normalize_given_name(text, text) from public, anon, authenticated;

create or replace function public.users_normalize_given_name()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  apply boolean := false;
begin
  if tg_op = 'INSERT' then
    apply := new.locale = 'ru';
  elsif new.display_name is distinct from old.display_name and new.locale = 'ru' then
    apply := true;
  elsif new.locale = 'ru'
    and old.locale is null
    and new.display_name is not distinct from old.display_name then
    apply := true;
  end if;

  if apply then
    new.display_name := public.normalize_given_name(new.display_name, 'ru');
  end if;
  return new;
end;
$$;

comment on function public.users_normalize_given_name() is
  'On name write with locale ru, or when locale first becomes ru from empty. A later switch from another language does not rewrite the name.';

revoke all on function public.users_normalize_given_name() from public, anon, authenticated;

drop trigger if exists users_normalize_given_name on public.users;
create trigger users_normalize_given_name
  before insert or update of display_name, locale on public.users
  for each row
  execute function public.users_normalize_given_name();

-- One-time splits and surname/name swaps from the reviewed list.
update public.users
set display_name = 'Александра', last_name = 'Vladykina'
where regexp_replace(btrim(display_name), '\s+', ' ', 'g') = 'Alexandra Vladykina'
  and (display_name is distinct from 'Александра' or last_name is distinct from 'Vladykina');

update public.users
set display_name = 'Aria'
where regexp_replace(btrim(display_name), '\s+', ' ', 'g') = 'Aria geler'
  and display_name is distinct from 'Aria';

update public.users
set display_name = 'Асель', last_name = 'Kadanova'
where regexp_replace(btrim(display_name), '\s+', ' ', 'g') = 'Asel Kadanova'
  and (display_name is distinct from 'Асель' or last_name is distinct from 'Kadanova');

update public.users
set display_name = 'Bernard', last_name = 'Washington'
where regexp_replace(btrim(display_name), '\s+', ' ', 'g') = 'Bernard Washington'
  and (display_name is distinct from 'Bernard' or last_name is distinct from 'Washington');

update public.users
set display_name = 'Dilber', last_name = 'Can'
where regexp_replace(btrim(display_name), '\s+', ' ', 'g') = 'Dilber Can'
  and (display_name is distinct from 'Dilber' or last_name is distinct from 'Can');

update public.users
set display_name = 'Дмитрий'
where regexp_replace(btrim(display_name), '\s+', ' ', 'g') = 'Dmitrii Krasnov'
  and display_name is distinct from 'Дмитрий';

update public.users
set display_name = 'Дмитрий', last_name = 'Pigushin'
where regexp_replace(btrim(display_name), '\s+', ' ', 'g') = 'Dmitry Pigushin'
  and (display_name is distinct from 'Дмитрий' or last_name is distinct from 'Pigushin');

update public.users
set display_name = 'Елена'
where regexp_replace(btrim(display_name), '\s+', ' ', 'g') = 'Elena P'
  and display_name is distinct from 'Елена';

update public.users
set display_name = 'Elena', last_name = 'Rutstein'
where regexp_replace(btrim(display_name), '\s+', ' ', 'g') = 'Elena Rutstein'
  and (display_name is distinct from 'Elena' or last_name is distinct from 'Rutstein');

update public.users
set display_name = 'Ирина', last_name = 'Hodlovska'
where regexp_replace(btrim(display_name), '\s+', ' ', 'g') = 'Iryna Hodlovska'
  and (display_name is distinct from 'Ирина' or last_name is distinct from 'Hodlovska');

update public.users
set display_name = 'Iva', last_name = 'Udash'
where regexp_replace(btrim(display_name), '\s+', ' ', 'g') = 'Iva udash'
  and (display_name is distinct from 'Iva' or last_name is distinct from 'Udash');

update public.users
set display_name = 'Katarina', last_name = 'Tibaut'
where regexp_replace(btrim(display_name), '\s+', ' ', 'g') = 'Katarina Tibaut'
  and (display_name is distinct from 'Katarina' or last_name is distinct from 'Tibaut');

update public.users
set display_name = 'Лара', last_name = 'Dan'
where regexp_replace(btrim(display_name), '\s+', ' ', 'g') = 'Lara Dan'
  and (display_name is distinct from 'Лара' or last_name is distinct from 'Dan');

update public.users
set display_name = 'Margarita'
where regexp_replace(btrim(display_name), '\s+', ' ', 'g') = 'Margarita Hintukainen'
  and display_name is distinct from 'Margarita';

update public.users
set display_name = 'Марианна', last_name = 'Bede'
where regexp_replace(btrim(display_name), '\s+', ' ', 'g') = 'Marianna Bede'
  and (display_name is distinct from 'Марианна' or last_name is distinct from 'Bede');

update public.users
set display_name = 'Muhammad', last_name = 'Toshmatov'
where regexp_replace(btrim(display_name), '\s+', ' ', 'g') = 'Muhammad Toshmatov'
  and (display_name is distinct from 'Muhammad' or last_name is distinct from 'Toshmatov');

update public.users
set display_name = 'Ольга', last_name = 'Nerland'
where regexp_replace(btrim(display_name), '\s+', ' ', 'g') = 'Olga nerland'
  and (display_name is distinct from 'Ольга' or last_name is distinct from 'Nerland');

update public.users
set display_name = 'Raage', last_name = 'Ali'
where regexp_replace(btrim(display_name), '\s+', ' ', 'g') = 'Raage Ali'
  and (display_name is distinct from 'Raage' or last_name is distinct from 'Ali');

update public.users
set display_name = 'Ramila', last_name = 'Karaca'
where regexp_replace(btrim(display_name), '\s+', ' ', 'g') = 'Ramila Karaca'
  and (display_name is distinct from 'Ramila' or last_name is distinct from 'Karaca');

update public.users
set display_name = 'Ruta'
where regexp_replace(btrim(display_name), '\s+', ' ', 'g') = 'Ruta Mon'
  and display_name is distinct from 'Ruta';

update public.users
set display_name = 'Саша'
where regexp_replace(btrim(display_name), '\s+', ' ', 'g') = 'Sashka Yakimova'
  and display_name is distinct from 'Саша';

update public.users
set display_name = 'Татьяна', last_name = 'Rolzing'
where regexp_replace(btrim(display_name), '\s+', ' ', 'g') = 'Tatiana rolzing'
  and (display_name is distinct from 'Татьяна' or last_name is distinct from 'Rolzing');

update public.users
set display_name = 'Татьяна'
where regexp_replace(btrim(display_name), '\s+', ' ', 'g') = 'Tatiana Tsoma'
  and display_name is distinct from 'Татьяна';

update public.users
set display_name = 'Зоя'
where regexp_replace(btrim(display_name), '\s+', ' ', 'g') = 'Zoja Marta'
  and display_name is distinct from 'Зоя';

update public.users
set display_name = 'Аида', last_name = 'Шкляр'
where regexp_replace(btrim(display_name), '\s+', ' ', 'g') = 'Аида Шкляр'
  and (display_name is distinct from 'Аида' or last_name is distinct from 'Шкляр');

update public.users
set display_name = 'Александр', last_name = 'Жихарев'
where regexp_replace(btrim(display_name), '\s+', ' ', 'g') = 'Александр Жихарев'
  and (display_name is distinct from 'Александр' or last_name is distinct from 'Жихарев');

update public.users
set display_name = 'Алёна'
where regexp_replace(btrim(display_name), '\s+', ' ', 'g') = 'Алена Келлер'
  and display_name is distinct from 'Алёна';

update public.users
set display_name = 'Алла'
where regexp_replace(btrim(display_name), '\s+', ' ', 'g') = 'Алла Александровна'
  and display_name is distinct from 'Алла';

update public.users
set display_name = 'Анастасия', last_name = 'Калинникова'
where regexp_replace(btrim(display_name), '\s+', ' ', 'g') = 'Анастасия Калинникова'
  and (display_name is distinct from 'Анастасия' or last_name is distinct from 'Калинникова');

update public.users
set display_name = 'Анастасия', last_name = 'Крицкая'
where regexp_replace(btrim(display_name), '\s+', ' ', 'g') = 'Анастасия Крицкая'
  and (display_name is distinct from 'Анастасия' or last_name is distinct from 'Крицкая');

update public.users
set display_name = 'Анджей'
where regexp_replace(btrim(display_name), '\s+', ' ', 'g') = 'Анджей Жуковский'
  and display_name is distinct from 'Анджей';

update public.users
set display_name = 'Анна'
where regexp_replace(btrim(display_name), '\s+', ' ', 'g') = 'Анна Аснина'
  and display_name is distinct from 'Анна';

update public.users
set display_name = 'Анна'
where regexp_replace(btrim(display_name), '\s+', ' ', 'g') = 'Анна Викторовна'
  and display_name is distinct from 'Анна';

update public.users
set display_name = 'Анна-Мария'
where regexp_replace(btrim(display_name), '\s+', ' ', 'g') = 'Анна Мария'
  and display_name is distinct from 'Анна-Мария';

update public.users
set display_name = 'Анна', last_name = 'Нордин'
where regexp_replace(btrim(display_name), '\s+', ' ', 'g') = 'Анна Нордин'
  and (display_name is distinct from 'Анна' or last_name is distinct from 'Нордин');

update public.users
set display_name = 'Татьяна', last_name = 'Артамонова'
where regexp_replace(btrim(display_name), '\s+', ' ', 'g') = 'Артамонова Татьяна'
  and (display_name is distinct from 'Татьяна' or last_name is distinct from 'Артамонова');

update public.users
set display_name = 'Юлия'
where regexp_replace(btrim(display_name), '\s+', ' ', 'g') = 'Баженова Юлия'
  and display_name is distinct from 'Юлия';

update public.users
set display_name = 'Валентина', last_name = 'Оливер'
where regexp_replace(btrim(display_name), '\s+', ' ', 'g') = 'Валентина Оливер'
  and (display_name is distinct from 'Валентина' or last_name is distinct from 'Оливер');

update public.users
set display_name = 'Добринка'
where regexp_replace(btrim(display_name), '\s+', ' ', 'g') = 'Добринка Гешева'
  and display_name is distinct from 'Добринка';

update public.users
set display_name = 'Ева'
where regexp_replace(btrim(display_name), '\s+', ' ', 'g') = 'Ева В'
  and display_name is distinct from 'Ева';

update public.users
set display_name = 'Ирина'
where regexp_replace(btrim(display_name), '\s+', ' ', 'g') = 'Ирина Ники'
  and display_name is distinct from 'Ирина';

update public.users
set display_name = 'Кристина', last_name = 'Скуратова'
where regexp_replace(btrim(display_name), '\s+', ' ', 'g') = 'Кристина Скуратова'
  and (display_name is distinct from 'Кристина' or last_name is distinct from 'Скуратова');

update public.users
set display_name = 'Кристина', last_name = 'Николова'
where regexp_replace(btrim(display_name), '\s+', ' ', 'g') = 'Кръстина Асенова Николова'
  and (display_name is distinct from 'Кристина' or last_name is distinct from 'Николова');

update public.users
set display_name = 'Лариса', last_name = 'Минаева'
where regexp_replace(btrim(display_name), '\s+', ' ', 'g') = 'Лариса Минаева'
  and (display_name is distinct from 'Лариса' or last_name is distinct from 'Минаева');

update public.users
set display_name = 'Людмила', last_name = 'Красильникова'
where regexp_replace(btrim(display_name), '\s+', ' ', 'g') = 'Людмила Красильникова'
  and (display_name is distinct from 'Людмила' or last_name is distinct from 'Красильникова');

update public.users
set display_name = 'Людмила', last_name = 'Малахова'
where regexp_replace(btrim(display_name), '\s+', ' ', 'g') = 'Людмила Малахова'
  and (display_name is distinct from 'Людмила' or last_name is distinct from 'Малахова');

update public.users
set display_name = 'Людмила'
where regexp_replace(btrim(display_name), '\s+', ' ', 'g') = 'Людмила Роман'
  and display_name is distinct from 'Людмила';

update public.users
set display_name = 'Мариана'
where regexp_replace(btrim(display_name), '\s+', ' ', 'g') = 'Мариана Григориоу'
  and display_name is distinct from 'Мариана';

update public.users
set display_name = 'Марьян', last_name = 'Чернявский'
where regexp_replace(btrim(display_name), '\s+', ' ', 'g') = 'Марьян Чернявский'
  and (display_name is distinct from 'Марьян' or last_name is distinct from 'Чернявский');

update public.users
set display_name = 'Надежда'
where regexp_replace(btrim(display_name), '\s+', ' ', 'g') = 'Надежда Протасова'
  and display_name is distinct from 'Надежда';

update public.users
set display_name = 'Наталия', last_name = 'Зырянова'
where regexp_replace(btrim(display_name), '\s+', ' ', 'g') = 'Наталия Зырянова'
  and (display_name is distinct from 'Наталия' or last_name is distinct from 'Зырянова');

update public.users
set display_name = 'Неля', last_name = 'Кузнецова'
where regexp_replace(btrim(display_name), '\s+', ' ', 'g') = 'Неля Кузнецова'
  and (display_name is distinct from 'Неля' or last_name is distinct from 'Кузнецова');

update public.users
set display_name = 'Нина', last_name = 'Дудова'
where regexp_replace(btrim(display_name), '\s+', ' ', 'g') = 'Нина Дудова'
  and (display_name is distinct from 'Нина' or last_name is distinct from 'Дудова');

update public.users
set display_name = 'Нургуль', last_name = 'Лэйн'
where regexp_replace(btrim(display_name), '\s+', ' ', 'g') = 'Нургуль Лэйн'
  and (display_name is distinct from 'Нургуль' or last_name is distinct from 'Лэйн');

update public.users
set display_name = 'Наталья', last_name = 'Одар'
where regexp_replace(btrim(display_name), '\s+', ' ', 'g') = 'Одар Наталья'
  and (display_name is distinct from 'Наталья' or last_name is distinct from 'Одар');

update public.users
set display_name = 'Ольга'
where regexp_replace(btrim(display_name), '\s+', ' ', 'g') = 'Ольга Александровна'
  and display_name is distinct from 'Ольга';

update public.users
set display_name = 'Ольга'
where regexp_replace(btrim(display_name), '\s+', ' ', 'g') = 'Ольга Анатольевна'
  and display_name is distinct from 'Ольга';

update public.users
set display_name = 'Ольга'
where regexp_replace(btrim(display_name), '\s+', ' ', 'g') = 'Ольга Ивановна'
  and display_name is distinct from 'Ольга';

update public.users
set display_name = 'Радостина'
where regexp_replace(btrim(display_name), '\s+', ' ', 'g') = 'Радостина Александрова'
  and display_name is distinct from 'Радостина';

update public.users
set display_name = 'Руслана'
where regexp_replace(btrim(display_name), '\s+', ' ', 'g') = 'Руслана Симоненко'
  and display_name is distinct from 'Руслана';

update public.users
set display_name = 'Сана'
where regexp_replace(btrim(display_name), '\s+', ' ', 'g') = 'Сана Кия'
  and display_name is distinct from 'Сана';

update public.users
set display_name = 'Света', last_name = 'Бойко'
where regexp_replace(btrim(display_name), '\s+', ' ', 'g') = 'Свєта Бойко'
  and (display_name is distinct from 'Света' or last_name is distinct from 'Бойко');

update public.users
set display_name = 'Юрий'
where regexp_replace(btrim(display_name), '\s+', ' ', 'g') = 'Юрий Александрович'
  and display_name is distinct from 'Юрий';

update public.users
set display_name = 'Галина', last_name = 'Никитенко'
where regexp_replace(btrim(display_name), '\s+', ' ', 'g') = 'Nikitenko'
  and (display_name is distinct from 'Галина' or last_name is distinct from 'Никитенко');

update public.users
set display_name = 'Наталия', last_name = 'Перевозова'
where regexp_replace(btrim(display_name), '\s+', ' ', 'g') = 'Perevozova'
  and (display_name is distinct from 'Наталия' or last_name is distinct from 'Перевозова');

update public.users
set display_name = 'Нигина', last_name = 'Жумаева'
where regexp_replace(btrim(display_name), '\s+', ' ', 'g') = 'Jumaeva'
  and (display_name is distinct from 'Нигина' or last_name is distinct from 'Жумаева');

update public.users
set display_name = 'Алёна'
where regexp_replace(btrim(display_name), '\s+', ' ', 'g') = 'alenaklishina'
  and display_name is distinct from 'Алёна';

update public.users
set display_name = 'Анна'
where regexp_replace(btrim(display_name), '\s+', ' ', 'g') = 'Annaturitsina'
  and display_name is distinct from 'Анна';

update public.users
set display_name = 'Олеся'
where regexp_replace(btrim(display_name), '\s+', ' ', 'g') = 'fink.olesia'
  and display_name is distinct from 'Олеся';

update public.users
set display_name = 'Анна', last_name = 'Майер'
where regexp_replace(btrim(display_name), '\s+', ' ', 'g') = 'Maйер'
  and (display_name is distinct from 'Анна' or last_name is distinct from 'Майер');

-- Dictionary pass for Russian profiles (single names, homoglyphs, typos, nicks).
update public.users u
set display_name = public.normalize_given_name(u.display_name, 'ru')
where u.locale = 'ru'
  and u.display_name is distinct from public.normalize_given_name(u.display_name, 'ru');

do $$
begin
  if public.normalize_given_name('Olga', 'ru') is distinct from 'Ольга' then
    raise exception 'Olga';
  end if;
  if public.normalize_given_name('olga', 'ru') is distinct from 'Ольга' then
    raise exception 'olga';
  end if;
  if public.normalize_given_name('Olga', 'en') is distinct from 'Olga' then
    raise exception 'en locale';
  end if;
  if public.normalize_given_name('Daiva', 'ru') is distinct from 'Daiva' then
    raise exception 'Daiva';
  end if;
  if public.normalize_given_name('Lisa', 'ru') is distinct from 'Lisa' then
    raise exception 'Lisa';
  end if;
  if public.normalize_given_name('Oльга', 'ru') is distinct from 'Ольга' then
    raise exception 'homoglyph';
  end if;
  if public.normalize_given_name('Aлена', 'ru') is distinct from 'Алёна' then
    raise exception 'Aлена';
  end if;
  if public.normalize_given_name('Ольгв', 'ru') is distinct from 'Ольга' then
    raise exception 'typo';
  end if;
  if public.normalize_given_name('eldvin2007', 'ru') is distinct from 'Элдвин' then
    raise exception 'eldvin';
  end if;
  if public.normalize_given_name('yanavoron777', 'ru') is distinct from 'Яна' then
    raise exception 'yana';
  end if;
  if public.normalize_given_name('Иван', 'ru') is distinct from 'Иван' then
    raise exception 'cyrillic';
  end if;
  if public.normalize_given_name('Nicolae', 'ru') is distinct from 'Николай' then
    raise exception 'Nicolae';
  end if;
end $$;
