export const legacyPreview=source=>!source.dataset&&source.origin==='analysis'&&Number.isInteger(source.provenance?.analysis?.page);
export const datasetColumns=source=>source?.dataset?.schema||[...new Set((source?.rows||[]).flatMap(row=>Object.keys(row)))];
export const datasetRowCount=source=>source.dataset?.rowCount??source.rows?.length??0;
export const usesReference=source=>Boolean(source.dataset?.queryDefinition||source.dataset?.materializedRef);
export const canUseInline=source=>!legacyPreview(source)&&!usesReference(source);
export const datasetRange=source=>legacyPreview(source)?'이전 미리보기 등록본 · '+datasetRowCount(source)+'행':
  source.dataset?.kind==='sample'?'사용자 지정 표본':source.dataset?.kind==='aggregate'?'전체 조건의 집계 결과':
  usesReference(source)?'원본 참조 · 조건 전체':source.type==='API'?'API 수집본':'전체 등록 범위';

export function buildDataset({kind,result,execution,originalRef,rightRef,at}) {
  const sample=kind==='sample',aggregate=kind==='aggregate';
  if(!['virtual','sample','aggregate','materialized'].includes(kind)) throw new Error('데이터셋 저장 방식을 확인하세요.');
  const {columns,total,matched,filtered,excluded,missing,duplicateCount,previewRows,page,pageSize,groups,sum,numeric}=result;
  if(sample&&(!previewRows.length||result.previewTruncated)) throw new Error('생략 없이 표시된 페이지를 선택하세요.');
  const groupColumns=['그룹','행 수','합계','평균'];
  const rows=sample?previewRows:aggregate?(groups.length?groups:[{key:'전체',count:matched,sum,numeric}]).map(group=>({
    그룹:group.key,'행 수':group.count,합계:group.numeric?group.sum:null,평균:group.numeric?group.sum/group.numeric:null
  })):[];
  const {page:ignoredPage,pageSize:ignoredSize,...options}=execution.options;
  const definition={settings:execution.settings,rightSettings:execution.rightSettings,options,rightRef:rightRef||null};
  return {rows,dataset:{schemaVersion:1,kind,sourceType:rightRef?'join':options.trim||options.dropDuplicates||options.rename||options.transform||options.calculated?'processed':kind,
    schema:aggregate?groupColumns:columns,rowCount:sample||aggregate?rows.length:matched,columnCount:aggregate?groupColumns.length:columns.length,
    previewRows:sample||aggregate?[]:previewRows.slice(0,8),originalRef:originalRef||null,
    storageMode:originalRef?.kind||'inline',originalVersion:originalRef?.sha256||originalRef?.version||null,queryDefinition:kind==='virtual'?definition:null,
    processingDefinition:definition,qualityProfile:{missing,duplicateCount},
    lineage:{at,rootRows:total,matchedRows:matched,filteredRows:filtered,excludedRows:excluded,
      join:result.join,
      ...(sample?{sample:{page,pageSize,rows:rows.length}}:{})}}};
}
