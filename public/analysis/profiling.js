const empty = value => value===null||value===undefined||String(value).trim()==='';
const numeric = values => values.filter(value=>!empty(value)&&Number.isFinite(Number(String(value).replaceAll(',',''))));
const dateLike = values => values.filter(value=>!empty(value)&&/^\d{4}[-/.]\d{1,2}(?:[-/.]\d{1,2})?/.test(String(value)));

export function profileRows(rows=[]) {
  const names=[...new Set(rows.flatMap(row=>Object.keys(row||{})))];
  const columns=names.map(name=>{
    const values=rows.map(row=>row?.[name]),present=values.filter(value=>!empty(value)),numbers=numeric(values),dates=dateLike(values);
    const type=present.length&&numbers.length/present.length>.8?'number':present.length&&dates.length/present.length>.8?'date':'category';
    const numericValues=numbers.map(value=>Number(String(value).replaceAll(',','')));
    return {name,type,missing:values.length-present.length,unique:new Set(present.map(String)).size,min:type==='number'?Math.min(...numericValues):null,max:type==='number'?Math.max(...numericValues):null,sum:type==='number'?numericValues.reduce((a,b)=>a+b,0):null,average:type==='number'?numericValues.reduce((a,b)=>a+b,0)/numericValues.length:null};
  });
  const signatures=rows.map(row=>JSON.stringify(names.map(name=>row?.[name]??null)));
  return {rowCount:rows.length,columnCount:names.length,columns,missing:columns.reduce((sum,item)=>sum+item.missing,0),duplicates:signatures.length-new Set(signatures).size,numericColumns:columns.filter(item=>item.type==='number').map(item=>item.name),categoricalColumns:columns.filter(item=>item.type==='category').map(item=>item.name),dateColumns:columns.filter(item=>item.type==='date').map(item=>item.name)};
}
