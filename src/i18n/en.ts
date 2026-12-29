/** Every string the reader sees. Other languages must provide the same keys. */
export const en = {
  'brand.tagline': 'A peaceful world of reading.',

  'nav.label': 'Main',
  'nav.library': 'Library',
  'nav.settings': 'Settings',

  'welcome.meaning': 'Say “aan”. In Khmer, it means to read.',
  'welcome.promise':
    'No account needed. Your library stays on this computer, and ANNN works offline.',
  'welcome.theme': 'Choose a theme',
  'welcome.start': 'Open my library',

  'library.title': 'Library',
  'library.empty.title': 'No books yet',
  'library.empty.body':
    'This early version of ANNN can’t open books. Adding EPUB and PDF files comes next.',

  'settings.title': 'Settings',
  'settings.theme': 'Theme',
  'settings.theme.help': 'System follows your computer’s light or dark setting.',
  'settings.data': 'Your data',
  'settings.data.help':
    'Everything ANNN remembers is kept in this folder. Nothing is sent anywhere.',
  'settings.about': 'About',
  'settings.about.version': 'Version {version}. Open source under the MIT license.',

  'theme.system': 'System',
  'theme.light': 'Light',
  'theme.dark': 'Dark',

  'error.start.title': 'ANNN couldn’t open your library data',
  'error.retry': 'Try again',
  'error.save': 'That change wasn’t saved.',
  'error.details': 'Details',
  'error.kind.io':
    'The data folder can’t be read or written. Check that the disk isn’t full and that you have permission to use the folder.',
  'error.kind.database':
    'The database file is damaged or in use. ANNN hasn’t changed it.',
  'error.kind.databaseTooNew':
    'This data was saved by a newer version of ANNN. Update ANNN to open it.',
  'error.kind.window': 'The window couldn’t be updated.',
  'error.kind.unknown': 'Something unexpected went wrong.',
} as const;
