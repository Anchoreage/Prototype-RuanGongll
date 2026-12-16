import globals from 'globals';

export default [{
  files:['src/**/*.{js,jsx}'],
  languageOptions:{
    globals:globals.browser,
    parserOptions:{ecmaFeatures:{jsx:true}}
  },
  rules:{
    'no-undef':'error',
    'no-unreachable':'error',
    'no-dupe-keys':'error',
    'no-unsafe-optional-chaining':'error',
    'no-constant-binary-expression':'error',
    'no-const-assign':'error',
    'no-restricted-properties':['error',{
      property:'randomUUID',message:'请通过 makeId() 生成客户端 ID，兼容非 HTTPS 访问。'
    }]
  }
},{
  files:['src/makeId.js'],
  rules:{'no-restricted-properties':'off'}
}];
